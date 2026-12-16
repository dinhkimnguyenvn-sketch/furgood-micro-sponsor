import React, { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowDown, ArrowDownUp, ArrowRight, ArrowUpRight, Banknote,
  Cat, Check, ChevronLeft, ChevronRight, CircleHelp, CreditCard, Dog, Download,
  FlaskConical, Globe, Heart, HeartHandshake, Landmark, MapPin, PawPrint, ReceiptText,
  Share2, ShieldCheck, Sparkles, Wallet, X, Zap,
} from 'lucide-react'
import pets from './pets.json'
import { itemIcons } from './care-icons'
import { careOptions, fullCareOption } from './ledger-options'
import { initialLanguage, LanguageContext, languages, rememberLanguage, translator, useLanguage } from './i18n'
import { petStory } from './pet-stories'
import './styles.css'

const paymentMethods = [
  { name: "Touch ’n Go eWallet", icon: Wallet },
  { name: 'GrabPay', icon: Wallet },
  { name: 'Bank card', icon: CreditCard },
  { name: 'PayPal Sandbox', icon: Banknote },
]
const Dashboard = lazy(() => import('./Dashboard'))
const filters = [
  { id: 'all', label: 'All pets', icon: PawPrint },
  { id: 'urgent', label: 'Most urgent', icon: Zap },
  { id: 'Dog', label: 'Dogs', icon: Dog },
  { id: 'Cat', label: 'Cats', icon: Cat },
  { id: 'low', label: 'Lowest cost', icon: ArrowDownUp },
]
const ledgerKey = 'furgood-receipts-v1'
const pendingKey = 'furgood-pending-sponsorship-v1'
const base = import.meta.env.BASE_URL
const sharedLedger = import.meta.env.VITE_FURGOOD_LEDGER === 'shared'

function readLedger() {
  try {
    const entries = JSON.parse(localStorage.getItem(ledgerKey) || '[]')
    return Array.isArray(entries) ? entries : []
  } catch {
    return []
  }
}

function currentTotal(pet, ledger, totals) {
  if (sharedLedger) return pet.raised + (totals[pet.id] ?? 0)
  return ledger.reduce((sum, entry) => entry.petId === pet.id && !entry.shared ? sum + entry.amount : sum, pet.raised)
}

function currentItems(pet, ledger, itemTotals) {
  if (sharedLedger) return itemTotals[pet.id] ?? {}
  const amounts = {}
  for (const entry of ledger) {
    if (entry.petId !== pet.id || entry.shared) continue
    const id = entry.itemId ?? pet.basket.find(item => item.title === entry.item
      || 'Towards ' + item.title.toLowerCase() === entry.item)?.id
    if (id) amounts[id] = (amounts[id] ?? 0) + entry.amount
  }
  return amounts
}

function pendingCheckout() {
  if (!sharedLedger) return null
  try {
    const pending = JSON.parse(sessionStorage.getItem(pendingKey) || 'null')
    return pending?.type === 'sponsor' && pending.pet && pending.item && pending.requestId && pending.method
      ? pending : null
  } catch { return null }
}

function rememberCheckout(pending) {
  try {
    if (pending) sessionStorage.setItem(pendingKey, JSON.stringify(pending))
    else sessionStorage.removeItem(pendingKey)
  } catch { /* The currently open checkout still keeps its request ID. */ }
}

function careLabel(t, title, partial) {
  const legacyPartial = title.startsWith('Towards ')
  const baseTitle = legacyPartial ? title.charAt(8).toUpperCase() + title.slice(9) : title
  const item = t(baseTitle)
  return partial || legacyPartial ? t('Towards {item}', { item: item.toLowerCase() }) : item
}

function Logo() {
  return <span className="brand"><span className="brand-mark"><PawPrint size={21} strokeWidth={2.4} /></span><span><strong>FurGood<span>.</span></strong><small>MICRO-SPONSOR</small></span></span>
}

function PetCard({ pet, total, itemTotals, onSponsor, ledgerReady }) {
  const { t, language, formatRM } = useLanguage()
  const percent = Math.min(100, Math.round(total / pet.goal * 100))
  const urgency = pet.urgency >= 90 ? 'Critical' : pet.urgency >= 80 ? 'High priority' : 'Needs care'
  const KindIcon = pet.kind === 'Dog' ? Dog : Cat
  const years = pet.age / 12
  const ageLabel = pet.age < 12 || pet.age % 12 ? t('{age} mo', { age: pet.age }) : t(years === 1 ? '{age} yr' : '{age} yrs', { age: years })
  const remaining = pet.goal - total
  const vaccination = { 0: 'Unvaccinated', 1: 'Partial / unknown', 2: 'Vaccinated' }[pet.vaccination] ?? 'Unknown'
  const sterilization = { 1: 'Yes', 2: 'No' }[pet.sterilized] ?? 'Unknown'
  const careReason = {
    injury: '30-day care · significant injury',
    stay: '30-day care · extended stay',
    risk: '30-day care · calibrated risk',
  }[pet.fosterReason]
  return <article className="pet-card">
    <div className="pet-media">
      <img src={`${base}pets/${pet.id}.jpg`} alt={t('{kind} in {name}’s sample profile', { kind: t(pet.kind), name: pet.name })} style={{ objectPosition: pet.position }} loading="lazy" draggable="false" onError={event => {
        if (!event.currentTarget.dataset.remote) {
          event.currentTarget.dataset.remote = 'true'
          event.currentTarget.src = `https://images.unsplash.com/photo-${pet.image}?auto=format&fit=crop&w=760&q=83`
        }
      }} />
      <span className={`urgency-tag ${urgency === 'Critical' ? 'critical' : urgency === 'High priority' ? 'priority' : 'care'}`}><Zap size={13} /> {t(urgency)}</span>
      <span className="score-tag" title={t('Urgency score out of 100')}>{pet.urgency}<small>{t('/100 urgency')}</small></span>
    </div>
    <div className="pet-content">
      <div className="flex items-start justify-between gap-2">
        <div><h3>{pet.name}</h3><div className="pet-meta"><KindIcon size={15} /> {t(pet.kind)} <span>·</span> {ageLabel} <span>·</span> <MapPin size={14} /> {pet.city}</div></div>
        <span className="risk-tag" title={t('Estimated adoption risk from the LightGBM model')}>{t('{risk}% adoption risk', { risk: pet.risk })}</span>
      </div>
      <p className="pet-story">{petStory(pet, language)}</p>
      <dl className="pet-facts">
        <div><dt>{t('Vaccination')}</dt><dd>{t(vaccination)}</dd></div>
        <div><dt>{t('Sterilization')}</dt><dd>{t(sterilization)}</dd></div>
        <div><dt>{t('Shelter stay')}</dt><dd>{Number.isFinite(pet.stay) ? t('{days} days', { days: pet.stay }) : t('Unknown')}</dd></div>
      </dl>
      {careReason && <p className="pet-care-reason"><Heart size={13} /> {t(careReason)}</p>}
      <div className="fund-values"><span><strong>{formatRM(total)}</strong> {t('raised')}</span><span>{formatRM(pet.goal)} {t('goal')}</span></div>
      <div className="progress" role="progressbar" aria-label={t('{name} funding progress', { name: pet.name })} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}><span style={{ width: percent + '%' }} /></div>
      <div className="basket">
        <h4><Sparkles size={15} /> {t('Smart Care-Basket')}</h4>
        {careOptions(pet, remaining, itemTotals).map(item => {
          const Icon = itemIcons[item.icon]
          const available = ledgerReady && item.price > 0
          const label = t(item.title)
          if (item.balance === 0) return <div className="basket-item" key={item.id}>
            <span className="item-icon"><Icon size={16} /></span><span>{label}</span><strong>{t('Fully funded')}</strong>
          </div>
          if (!item.partial) return (
            <button className="basket-item" key={item.id} type="button" disabled={!available} onClick={() => onSponsor(pet, item)}
              aria-label={t('Sponsor {item} for {name}, {amount}', { item: label, name: pet.name, amount: formatRM(item.price) })}>
              <span className="item-icon"><Icon size={16} /></span><span>{label}</span><strong>{formatRM(item.balance)}</strong><ChevronRight size={15} />
            </button>
          )
          const full = fullCareOption(item)
          return <div className="basket-item basket-item-with-options" key={item.id}>
            <span className="item-icon"><Icon size={16} /></span><span className="basket-item-title">{label}</span>
            <div className="basket-choices">
              <button type="button" disabled={!available} onClick={() => onSponsor(pet, item)}
                aria-label={t('Partially fund {item} for {name}, {amount}', { item: label, name: pet.name, amount: formatRM(item.price) })}>
                {t('Contribute {amount}', { amount: formatRM(item.price) })}
              </button>
              <button type="button" disabled={!ledgerReady || full.price > remaining} onClick={() => onSponsor(pet, full)}
                aria-label={t('Fully fund {item} for {name}, {amount}', { item: label, name: pet.name, amount: formatRM(full.price) })}>
                {t(item.balance < item.fullPrice ? 'Fund remaining {amount}' : 'Fund full {amount}', { amount: formatRM(full.price) })}
              </button>
            </div>
          </div>
        })}
        {total >= pet.goal && <p className="goal-note"><Check size={14} /> {t('Funding goal reached')}</p>}
      </div>
    </div>
  </article>
}

function Flow({ shelter }) {
  const { t } = useLanguage()
  return <div className="money-flow">
    <span><Heart size={17} /> {t('Your care item')}</span><ArrowRight size={16} />
    <span><Landmark size={17} /> {shelter ?? t('Shelter or rescuer')}</span><ArrowRight size={16} />
    <span><ReceiptText size={17} /> {t('Digital receipt')}</span>
  </div>
}

function receiptText(entry, { t, locale, formatRM }) {
  return [
    t('FurGood · Digital Care Receipt (simulation)'), entry.id, new Date(entry.date).toLocaleString(locale),
    t('{amount} · {item} for {name}', { amount: formatRM(entry.amount), item: careLabel(t, entry.item, entry.partial), name: entry.petName }),
    t('100% allocated to {shelter}', { shelter: entry.shelter }), t('Payment method: {method}', { method: t(entry.method) }), t('No funds were transferred.'),
  ].join('\n')
}

function Receipt({ entry }) {
  const locale = useLanguage()
  const { t, formatRM } = locale
  const [status, setStatus] = useState('')
  const text = receiptText(entry, locale)
  async function share() {
    try {
      if (navigator.share) {
        await navigator.share({ title: 'FurGood · ' + t('Digital Care Receipt'), text })
        setStatus('Receipt shared.')
      } else {
        await navigator.clipboard.writeText(text)
        setStatus('Receipt copied.')
      }
    } catch (error) {
      if (error.name !== 'AbortError') setStatus('Copy unavailable. Download the receipt to share it.')
    }
  }
  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = entry.id + '.txt'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <>
    <div className="dialog-icon"><Check size={25} /></div>
    <h2 id="dialog-title">{t('Digital Care Receipt')}</h2><p>{t('Your simulated sponsorship for {name} is recorded.', { name: entry.petName })}</p>
    <div className="receipt-lines">
      <div><span>{t('Receipt')}</span><strong>{entry.id}</strong></div>
      <div><span>{t('Care item')}</span><strong>{careLabel(t, entry.item, entry.partial)}</strong></div>
      <div><span>{t('Method')}</span><strong>{t(entry.method)}</strong></div>
      <div><span>{t('100% allocated to {shelter}', { shelter: entry.shelter })}</span><strong>{formatRM(entry.amount)}</strong></div>
    </div>
    <div className="dialog-actions"><button className="primary-button" onClick={share}><Share2 size={17} /> {t('Share receipt')}</button><button className="secondary-button" onClick={download}><Download size={17} /> {t('Download')}</button></div>
    <p className="feedback" role="status">{t(status)}</p>
  </>
}

function Dialog({ modal, onClose, onPay, onClickReceipt, ledger }) {
  const { t, formatRM } = useLanguage()
  const dialogRef = useRef(null)
  const [method, setMethod] = useState(modal.method ?? paymentMethods[0].name)
  const [error, setError] = useState('')
  const [paying, setPaying] = useState(false)
  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  const sponsor = modal.type === 'sponsor'
  return <dialog ref={dialogRef} className="dialog" aria-labelledby="dialog-title" onCancel={event => { event.preventDefault(); if (!paying) onClose() }} onClick={event => { if (!paying && event.target === event.currentTarget) onClose() }}>
    <div className="dialog-content">
      <button className="icon-button dialog-close" onClick={onClose} disabled={paying} aria-label={t('Close dialog')}><X size={20} /></button>
      {sponsor ? <>
        <div className="dialog-icon"><HeartHandshake size={25} /></div>
        <h2 id="dialog-title">{t('Care for {name}', { name: modal.pet.name })}</h2>
        <p>{careLabel(t, modal.item.title, modal.item.partial)} · <strong>{formatRM(modal.item.price)}</strong></p>
        <div className="flow-panel"><strong>{t('100% goes to the rescuer')}</strong><Flow shelter={modal.pet.shelter} /></div>
        <fieldset className="payment-methods" disabled={paying || Boolean(modal.method)}><legend>{t('Choose a simulated payment method')}</legend>
          {paymentMethods.map(({ name, icon: Icon }) => <label key={name} className={method === name ? 'selected' : ''}><input type="radio" name="method" value={name} checked={method === name} onChange={() => setMethod(name)} /><Icon size={18} />{t(name)}</label>)}
        </fieldset>
        <button className="primary-button w-full justify-center" disabled={paying} onClick={async () => {
          setPaying(true)
          const message = await onPay(modal, method)
          if (message) { setError(message); setPaying(false) }
        }}>{t('Simulate sponsorship')} · {formatRM(modal.item.price)} <ArrowRight size={17} /></button>
        <p className="feedback" role="status">{t(error || (modal.method ? 'Retry this sponsorship to recover its receipt.' : 'Demo only. No charges or payment details.'))}</p>
      </> : modal.type === 'receipt' ? <Receipt entry={modal.entry} /> : modal.type === 'history' ? <>
        <div className="dialog-icon"><ReceiptText size={25} /></div><h2 id="dialog-title">{t('Your receipts')}</h2>
        <p>{t('Simulated sponsorships saved in this browser.')}</p>
        <div className="receipt-list">{ledger.length ? ledger.map(entry => <button key={entry.id} onClick={() => onClickReceipt(entry)}><span><strong>{entry.petName} · {careLabel(t, entry.item, entry.partial)}</strong><small>{entry.id}</small></span><strong>{formatRM(entry.amount)}</strong><ChevronRight size={16} /></button>) : <p className="empty-note">{t('Your first care receipt will appear here.')}</p>}</div>
      </> : <>
        <div className="dialog-icon"><ShieldCheck size={25} /></div><h2 id="dialog-title">{t('How sponsorship works')}</h2>
        <ol className="how-list"><li>{t('Choose a pet and the specific care item you’d like to fund.')}</li><li>{t('Pick a payment method to complete a one-tap demo sponsorship.')}</li><li>{t('See your contribution in the funding bar and share your digital care receipt.')}</li></ol>
        <div className="flow-panel"><strong>{t('100% of the item price allocated to the rescuer')}</strong><Flow /></div>
        <p>{t('Payments and allocations are simulated. Pet profiles are sample data.')}</p>
      </>}
    </div>
  </dialog>
}

function App() {
  const { t, language, setLanguage } = useLanguage()
  const [page, setPage] = useState(() => location.hash === '#dashboard' ? 'dashboard' : 'explore')
  const [filter, setFilter] = useState('all')
  const [ledger, setLedger] = useState(readLedger)
  const [totals, setTotals] = useState({})
  const [itemTotals, setItemTotals] = useState({})
  const [ledgerState, setLedgerState] = useState(sharedLedger ? 'loading' : 'local')
  const [modal, setModal] = useState(pendingCheckout)
  const track = useRef(null)
  const submitting = useRef(false)
  const [edges, setEdges] = useState({ start: true, end: false })
  const mergeTotals = ({ totals: updates, items }) => {
    setTotals(previous => Object.fromEntries(pets.map(pet => [
      pet.id, Math.max(previous[pet.id] ?? 0, updates[pet.id] ?? 0),
    ])))
    if (items) setItemTotals(previous => Object.fromEntries(pets.map(pet => [pet.id,
      Object.fromEntries(pet.basket.map(item => [item.id,
        Math.max(previous[pet.id]?.[item.id] ?? 0, items[pet.id]?.[item.id] ?? 0),
      ])),
    ])))
  }
  useEffect(() => {
    if (!sharedLedger || page !== 'explore') return
    const controller = new AbortController()
    let refreshing = false
    async function refresh() {
      if (document.hidden || refreshing) return
      refreshing = true
      try {
        const response = await fetch('/api/ledger', { signal: controller.signal })
        if (!response.ok) throw new Error()
        const data = await response.json()
        if (!controller.signal.aborted) {
          mergeTotals(data)
          setLedgerState('synced')
        }
      } catch {
        if (!controller.signal.aborted) setLedgerState('offline')
      } finally {
        refreshing = false
      }
    }
    refresh()
    const interval = window.setInterval(refresh, 12000 + Math.random() * 2000)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller.abort()
      window.clearInterval(interval)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [page])
  useEffect(() => {
    const syncLedger = event => { if (event.key === ledgerKey || event.key === null) setLedger(readLedger()) }
    const syncPage = () => setPage(location.hash === '#dashboard' ? 'dashboard' : 'explore')
    window.addEventListener('storage', syncLedger)
    window.addEventListener('hashchange', syncPage)
    return () => { window.removeEventListener('storage', syncLedger); window.removeEventListener('hashchange', syncPage) }
  }, [])
  useEffect(() => {
    const element = track.current
    if (!element) return
    const update = () => setEdges({ start: element.scrollLeft < 4, end: element.scrollLeft + element.clientWidth >= element.scrollWidth - 4 })
    element.scrollLeft = 0
    update()
    const resize = new ResizeObserver(update)
    resize.observe(element)
    element.addEventListener('scroll', update, { passive: true })
    return () => { resize.disconnect(); element.removeEventListener('scroll', update) }
  }, [filter, page])
  function go(next) {
    setPage(next)
    location.hash = next === 'dashboard' ? 'dashboard' : 'explore'
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  function scrollTrack(direction) {
    const element = track.current
    if (element) element.scrollBy({ left: direction * (element.firstElementChild.getBoundingClientRect().width + 20), behavior: 'smooth' })
  }
  function sponsor(pet, item) {
    submitting.current = false
    setModal(pendingCheckout() ?? { type: 'sponsor', pet, item, requestId: crypto.randomUUID() })
  }
  async function pay({ pet, item, requestId }, method) {
    if (submitting.current) return ''
    submitting.current = true
    const save = () => {
      const current = readLedger()
      if (currentTotal(pet, current, {}) + item.price > pet.goal) {
        setLedger(current)
        return 'This care item now exceeds the remaining goal.'
      }
      const remaining = pet.goal - currentTotal(pet, current, {})
      const share = careOptions(pet, remaining, currentItems(pet, current, {})).find(option => option.id === item.id)
      const expected = item.funding === 'full' ? fullCareOption(share).price : share.price
      if (expected !== item.price || item.price <= 0) {
        setLedger(current)
        return 'The remaining care budget changed. Reopen checkout to see the new amount.'
      }
      const entry = {
        id: 'FG-' + requestId.toUpperCase(), petId: pet.id, petName: pet.name, itemId: item.id,
        item: item.title, partial: item.partial || false, amount: item.price, shelter: pet.shelter, method, date: new Date().toISOString(),
      }
      const next = [entry, ...current]
      localStorage.setItem(ledgerKey, JSON.stringify(next))
      setLedger(next)
      setModal({ type: 'receipt', entry })
      return ''
    }
    try {
      if (sharedLedger) {
        rememberCheckout({ type: 'sponsor', pet, item, requestId, method })
        const response = await fetch('/api/ledger', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ petId: pet.id, itemId: item.id, expectedAmount: item.price, funding: item.funding, method, requestId }),
        })
        const data = await response.json()
        if (data.totals) mergeTotals(data)
        if (!response.ok) {
          if (['goal', 'item', 'rate', 'conflict', 'invalid'].includes(data.error)) rememberCheckout(null)
          if (data.error === 'item') return 'The remaining care budget changed. Reopen checkout to see the new amount.'
          if (data.error === 'goal') return 'This care item now exceeds the remaining goal.'
          if (data.error === 'rate') return 'Too many demo sponsorships. Try again in a few minutes.'
          if (data.error === 'conflict') return 'Close and reopen checkout before trying a different payment method.'
          if (response.status >= 500) setModal({ type: 'sponsor', pet, item, requestId, method })
          return 'Shared funding is temporarily unavailable. Try again without closing this checkout.'
        }
        const entry = { ...data.receipt, shared: true }
        const saveReceipt = () => {
          const next = [entry, ...readLedger().filter(previous => previous.id !== entry.id)]
          try { localStorage.setItem(ledgerKey, JSON.stringify(next)) } catch { /* The server has already accepted it. */ }
          setLedger(next)
        }
        if (navigator.locks) await navigator.locks.request(ledgerKey, saveReceipt)
        else saveReceipt()
        rememberCheckout(null)
        setModal({ type: 'receipt', entry })
        return ''
      }
      return navigator.locks ? await navigator.locks.request(ledgerKey, save) : save()
    } catch {
      if (sharedLedger) {
        setModal({ type: 'sponsor', pet, item, requestId, method })
        return 'Shared funding is temporarily unavailable. Try again without closing this checkout.'
      }
      return 'The receipt could not be saved. Check that browser storage is available.'
    } finally {
      submitting.current = false
    }
  }
  const visible = pets.filter(pet => !['Dog', 'Cat'].includes(filter) || pet.kind === filter)
  if (filter === 'urgent') visible.sort((a, b) => b.urgency - a.urgency)
  if (filter === 'low') {
    const lowest = pet => {
      const remaining = pet.goal - currentTotal(pet, ledger, totals)
      return Math.min(...careOptions(pet, remaining, currentItems(pet, ledger, itemTotals)).filter(item => item.price > 0).map(item => item.price), Infinity)
    }
    visible.sort((a, b) => lowest(a) - lowest(b) || b.urgency - a.urgency)
  }
  return <>
    <header className="topbar">
      <div className="shell nav">
        <button className="logo-button" onClick={() => go('explore')} aria-label={t('FurGood home')}><Logo /></button>
        <nav aria-label={t('Main navigation')}>
          <button className={page === 'explore' ? 'active' : ''} onClick={() => go('explore')}>{t('Explore pets')}</button>
          <button onClick={() => setModal({ type: 'how' })}>{t('How it works')}</button>
        </nav>
        <div className="nav-actions">
          <label className="language-picker">
            <span aria-hidden="true"><Globe size={16} /> {language.toUpperCase()}</span>
            <select aria-label={t('Language')} value={language} onChange={event => setLanguage(event.target.value)}>
              {Object.entries(languages).map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}
            </select>
          </label>
          <button className="icon-button history-button" aria-label={t('Your receipts')} title={t('Your receipts')} onClick={() => setModal({ type: 'history' })}><ReceiptText size={19} /></button>
          <button className={`judge-button ${page === 'dashboard' ? 'selected' : ''}`} onClick={() => go('dashboard')}><FlaskConical size={16} /><span>{t('Judge & Shelter Dashboard')}</span><ArrowUpRight className="judge-arrow" size={14} /></button>
        </div>
      </div>
    </header>
    {page === 'dashboard' ? <Suspense fallback={<main className="shell dashboard"><p role="status">{t('Loading dashboard…')}</p></main>}><Dashboard onBack={() => go('explore')} /></Suspense> : <main className="shell explore">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-inner">
          <span className="hero-label"><PawPrint size={14} /> {t('MICRO-SPONSORSHIP FOR RESCUE PETS')}</span>
          <h1 id="hero-title">{t('Small gifts.')}<br /><em>{t('Big tail wags.')}</em></h1>
          <p>{t('Sponsor a meal, medicine, or a vet visit for a rescue pet in Malaysia. Every ringgit goes to their care.')}</p>
          <button className="primary-button" onClick={() => document.getElementById('pets')?.scrollIntoView({ behavior: 'smooth' })}>{t('Find a pet to help')} <ArrowDown size={17} /></button>
        </div>
        <span className="hero-note"><ShieldCheck size={16} /> {t('100% to the rescuer')}</span>
      </section>
      <section className="pets-section" id="pets" aria-labelledby="pets-title">
        <div className="section-header">
          <div><span className="kicker"><span className="kicker-dot" /> {t('THE RESCUE LIST')}</span><h2 id="pets-title">{t('Meet the pets')}</h2><p>{t('Choose a care item for a pet who needs your help.')}</p></div>
          <div className="carousel-actions"><span>{t('{count} pets', { count: visible.length })}</span><button className="icon-button" onClick={() => scrollTrack(-1)} disabled={edges.start} aria-label={t('Previous pets')}><ChevronLeft size={20} /></button><button className="icon-button" onClick={() => scrollTrack(1)} disabled={edges.end} aria-label={t('Next pets')}><ChevronRight size={20} /></button></div>
        </div>
        <div className="filter-row" aria-label={t('Filter pets')}>{filters.map(({ id, label, icon: Icon }) => <button key={id} type="button" className={filter === id ? 'selected' : ''} aria-pressed={filter === id} onClick={() => setFilter(id)}><Icon size={16} />{t(label)}</button>)}</div>
        <p className="ledger-note" role="status">{t({
          synced: 'Shared demo funding · updates across devices',
          loading: 'Connecting to shared demo funding…',
          offline: 'Shared funding unavailable · retrying',
          local: 'Local demo funding · this browser only',
        }[ledgerState])}</p>
        <div className="pet-track" ref={track} tabIndex="0" aria-label={t('Swipe or use the arrow keys to browse pets')}>
          {visible.map(pet => <PetCard key={pet.id} pet={pet} total={currentTotal(pet, ledger, totals)} itemTotals={currentItems(pet, ledger, itemTotals)} onSponsor={sponsor} ledgerReady={ledgerState === 'local' || ledgerState === 'synced'} />)}
        </div>
      </section>
      <section className="transparency"><span className="dialog-icon"><ShieldCheck size={24} /></span><div><h2>{t('Follow every ringgit')}</h2><p>{t('100% of each simulated care item is allocated to the shelter or rescuer listed on the pet’s profile.')}</p><Flow /></div><button className="secondary-button" onClick={() => setModal({ type: 'how' })}><CircleHelp size={16} /> {t('How it works')}</button></section>
    </main>}
    <footer className="shell footer"><Logo /><p>{t('Demo for PetFinder.my and Malaysian rescue partners. Pet photos from')} <a href="https://unsplash.com/" target="_blank" rel="noreferrer">Unsplash</a>.</p><button onClick={() => setModal({ type: 'history' })}><ReceiptText size={16} /> {t('Your receipts')}</button></footer>
    {modal && <Dialog key={modal.type} modal={modal} ledger={ledger} onClose={() => setModal(null)} onPay={pay} onClickReceipt={entry => setModal({ type: 'receipt', entry })} />}
  </>
}

function LocalizedApp() {
  const [language, setLanguage] = useState(initialLanguage)
  useEffect(() => rememberLanguage(language), [language])
  const locale = language === 'en' ? 'en-MY' : language
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 })
  const formatRM = value => 'RM' + number.format(value)
  return <LanguageContext.Provider value={{ language, locale, setLanguage, formatRM, t: translator(language) }}><App /></LanguageContext.Provider>
}

createRoot(document.getElementById('root')).render(<LocalizedApp />)
