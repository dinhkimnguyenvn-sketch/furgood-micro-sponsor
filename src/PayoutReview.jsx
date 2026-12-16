import React, { useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { useLanguage } from './i18n'

const cases = [
  { label: 'Verified exam', reference: 'EX-104', amount: 50 },
  { label: 'Duplicate invoice', reference: 'EX-103', amount: 50 },
  { label: 'Overstated invoice', reference: 'EX-105', amount: 85 },
  { label: 'Unverified rescuer', reference: 'EX-106', amount: 50, unverified: true },
  { label: 'Clinic confirmation pending', reference: 'EX-107', amount: 50, pendingClinic: true },
]
const paidInvoices = new Set(['EX-103'])

export default function PayoutReview() {
  const { t, formatRM } = useLanguage()
  const [selected, setSelected] = useState(0)
  const [enteredAmount, setEnteredAmount] = useState('50')
  const [reviewed, setReviewed] = useState(false)
  const sample = cases[selected]
  const amount = Number(enteredAmount)
  const quote = 50
  const available = 50
  const limit = 100
  const checks = [
    [!sample.unverified, 'Beneficiary account verified', 'Unverified rescuer'],
    [!sample.pendingClinic, 'Clinic confirmed invoice reference', 'Clinic confirmation pending'],
    [!paidInvoices.has(sample.reference), 'Invoice reference has not been paid', 'Duplicate invoice'],
    [amount <= Math.min(quote, available, limit), 'Amount within quote, settled funds and payout limit', 'Amount exceeds the quote, settled funds or payout limit'],
  ]
  const eligible = checks.every(([passed]) => passed)

  return <section className="dash-panel cost-panel" aria-labelledby="payout-review-heading">
    <h2 id="payout-review-heading"><ShieldCheck size={21} /> {t('Payout review simulator')}</h2>
    <p>{t('Try a sample claim for Max’s exam. The reviewer sees the clinic invoice, approved quote and available funds. All records are synthetic and no money moves.')}</p>
    <div className="payout-review-grid">
      <div className="cost-controls">
        <label>{t('Sample claim')}<select value={selected} onChange={event => {
          const index = Number(event.target.value)
          setSelected(index)
          setEnteredAmount(String(cases[index].amount))
          setReviewed(false)
        }}>{cases.map((claim, index) => <option value={index} key={claim.reference}>{t(claim.label)}</option>)}</select></label>
        <form className="payout-review-form" onSubmit={event => { event.preventDefault(); setReviewed(true) }}>
          <label>{t('Claimed amount (RM)')}<input type="number" min="0.01" max="1000000" step="0.01" required value={enteredAmount} onChange={event => {
            setEnteredAmount(event.target.value)
            setReviewed(false)
          }} /></label>
          <button className="primary-button" type="submit">{t('Review claim')}</button>
        </form>
        <dl className="cost-lines">
          <div><dt>{t('Invoice reference')}</dt><dd>{sample.reference}</dd></div>
          <div><dt>{t('Approved quote / settled funds')}</dt><dd>{formatRM(quote)} / {formatRM(available)}</dd></div>
          <div><dt>{t('New beneficiary limit')}</dt><dd>{formatRM(limit)}</dd></div>
        </dl>
      </div>
      <div aria-live="polite" className="payout-review-result">
        {reviewed ? <>
          <h3>{t(eligible ? 'Eligible for manual approval' : 'Payout held')}</h3>
          <ul>{checks.map(([passed, passLabel, holdLabel]) => <li key={passLabel}><strong className={passed ? undefined : 'payout-hold'}>{t(passed ? 'Pass' : 'Hold')}</strong> {t(passed ? passLabel : holdLabel)}</li>)}</ul>
          <p>{t(eligible ? 'A reviewer must sign off before any release.' : 'Resolve the failed checks before a reviewer can approve the claim.')}</p>
        </> : <p>{t('Run the review to see which checks pass and whether funds would be held.')}</p>}
      </div>
    </div>
  </section>
}
