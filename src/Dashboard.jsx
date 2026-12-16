import React, { useState } from 'react'
import { Activity, ArrowLeft, Banknote, FlaskConical, PawPrint, Sparkles } from 'lucide-react'
import { itemIcons } from './care-icons'
import { evaluatePet, modelEvaluation } from './model'
import { useLanguage } from './i18n'
import { careOptions } from './ledger-options'
import PayoutReview from './PayoutReview'
import PilotEconomics from './PilotEconomics'

const startingInput = { age: 24, kind: 'Dog', vaccination: 1, injury: 1, stay: 45 }
const fundingScenarios = [
  { label: 'Low-conversion scenario', conversion: 0.5, average: 10 },
  { label: 'Conservative scenario', conversion: 2, average: 20 },
  { label: 'Target scenario', conversion: 5, average: 25 },
]
const yesNo = [[1, 'Yes'], [2, 'No'], [3, 'Unsure']]
const listingFields = [
  ['gender', 'Sex', [[1, 'Male'], [2, 'Female'], [3, 'Mixed group']]],
  ['maturity', 'Adult size', [[1, 'Small'], [2, 'Medium'], [3, 'Large'], [4, 'Extra large']]],
  ['fur', 'Coat length', [[1, 'Short'], [2, 'Medium'], [3, 'Long']]],
  ['dewormed', 'Dewormed', yesNo],
  ['sterilized', 'Spayed or neutered', yesNo],
  ['mixedBreed', 'Mixed or multiple breeds', [[1, 'Yes'], [0, 'No']]],
  ['quantity', 'Pets in listing', null, '1'],
  ['fee', 'Adoption fee (RM)', null, '0', '0.01'],
  ['photos', 'Number of photos', null, '0'],
  ['videos', 'Number of videos', null, '0'],
]

export default function Dashboard({ onBack }) {
  const { t, locale, formatRM } = useLanguage()
  const [form, setForm] = useState(startingInput)
  const [result, setResult] = useState(() => evaluatePet(startingInput))
  const [latency, setLatency] = useState(null)
  const [visitors, setVisitors] = useState('1000')
  const [conversion, setConversion] = useState('5')
  const [average, setAverage] = useState('25')
  const monthlyUsers = Math.min(100000000, Math.max(0, Number(visitors) || 0))
  const contributions = monthlyUsers * Math.min(100, Math.max(0, Number(conversion) || 0)) / 100
  const projected = Math.round(contributions * Math.min(1000000, Math.max(0, Number(average) || 0)) * 100) / 100
  const setField = event => setForm(previous => ({ ...previous, [event.target.name]: event.target.value }))
  return <main className="shell dashboard">
    <button className="back-link" onClick={onBack}><ArrowLeft size={16} /> {t('Explore pets')}</button>
    <div className="dashboard-heading"><span className="kicker"><FlaskConical size={15} /> {t('Judge & Shelter Dashboard')}</span><h1>{t('Live ML Engine & Cost Simulator')}</h1><p>{t('Test a sample intake and see how much it costs to run the demo.')}</p></div>
    <div className="dashboard-grid">
      <section className="dash-panel">
        <h2><PawPrint size={21} /> {t('Pet intake')}</h2>
        <p>{t('Enter the details of a dog or cat to generate a care basket.')}</p>
        <form className="intake-form" onSubmit={event => {
          event.preventDefault()
          const start = performance.now()
          const next = evaluatePet({ ...form, age: Number(form.age), vaccination: Number(form.vaccination), injury: Number(form.injury), stay: Number(form.stay) })
          setLatency(performance.now() - start)
          setResult(next)
        }}>
          <label>{t('Species')}<select name="kind" value={form.kind} onChange={setField}><option value="Dog">{t('Dog')}</option><option value="Cat">{t('Cat')}</option></select></label>
          <label>{t('Age (months)')}<input name="age" type="number" min="0" max="360" step="1" required value={form.age} onChange={setField} /></label>
          <label>{t('Vaccination status')}<select name="vaccination" value={form.vaccination} onChange={setField}><option value="0">{t('Unvaccinated')}</option><option value="1">{t('Partially vaccinated / unknown')}</option><option value="2">{t('Vaccinated')}</option></select></label>
          <label>{t('Injury status')}<select name="injury" value={form.injury} onChange={setField}><option value="0">{t('None')}</option><option value="1">{t('Minor / recovering')}</option><option value="2">{t('Significant injury')}</option></select></label>
          <label>{t('Time in shelter (days)')}<input name="stay" type="number" min="0" max="3650" step="1" required value={form.stay} onChange={setField} /></label>
          <details className="listing-details">
            <summary>{t('Listing details (optional)')}</summary>
            <p>{t('Add any known details to score with the expanded model.')}</p>
            <div className="listing-fields">
              {listingFields.map(([name, label, options, min, step = '1']) => <label key={name}>{t(label)}{options ?
                <select name={name} value={form[name] ?? ''} onChange={setField}><option value="">{t('Not specified')}</option>{options.map(([code, option]) => <option key={code} value={code}>{t(option)}</option>)}</select> :
                <input name={name} type="number" min={min} step={step} value={form[name] ?? ''} onChange={setField} />
              }</label>)}
              <div className="listing-description">
                <label htmlFor="listing-description">{t('Listing description')}</label>
                <textarea id="listing-description" name="description" rows="3" value={form.description ?? ''} onChange={setField} />
              </div>
            </div>
          </details>
          <button className="primary-button" type="submit"><Sparkles size={17} /> {t('Run scoring')}</button>
        </form>
      </section>
      <section className="dash-panel" aria-live="polite">
        <h2><Activity size={21} /> {t('LightGBM result')}</h2>
        <p>{t({ text: 'Expanded model · listing description included', tabular: 'Expanded model · listing details included', basic: 'Basic model · age, species, vaccination and injury' }[result.mode])}</p>
        <div className="result-score"><strong>{result.risk}%</strong><span>{t('Estimated chance of still being unadopted 30 days after listing')}</span></div>
        <p>{t('Time in shelter is used for care suggestions.')}</p>
        <div className="basket"><h4><Sparkles size={15} /> {t('Suggested Smart Care-Basket')}</h4>{careOptions({ basket: result.basket }, Infinity).map(item => {
          const Icon = itemIcons[item.icon]
          return <div className="basket-item" key={item.id}><span className="item-icon"><Icon size={16} /></span><span>{t(item.title)}{item.partial && <small className="care-reference">{t('{amount} full item budget', { amount: formatRM(item.fullPrice) })}</small>}</span><strong>{formatRM(item.price)}</strong></div>
        })}</div>
        <p>{t('{days}-day food budget: {amount}', {
          days: result.fosterDays, amount: formatRM(result.fosterBudget),
        })}</p>
        {result.careProbability !== null && <p>{t('Calibrated care score: {risk}% · 65% threshold', {
          risk: Math.round(result.careProbability * 1000) / 10,
        })}</p>}
        <p>{t({
          injury: 'The 30-day plan opened because a significant injury was reported.',
          stay: 'Continuity plan applied after 30 days in shelter.',
          risk: 'The 30-day plan opened at 65% calibrated care risk.',
        }[result.fosterReason] ?? 'Significant injury, 30 days in shelter, or 65% calibrated care risk can open the 30-day plan.')}</p>
        <p>{t('ROC AUC on {count} held-out listings: {basic} basic · {tabular} listing details · {expanded} with description', {
          count: modelEvaluation.holdoutListings.toLocaleString(locale),
          basic: modelEvaluation.baselineRocAuc.toLocaleString(locale, { maximumFractionDigits: 4 }),
          tabular: modelEvaluation.tabularRocAuc.toLocaleString(locale, { maximumFractionDigits: 4 }),
          expanded: modelEvaluation.holdoutRocAuc.toLocaleString(locale, { maximumFractionDigits: 4 }),
        })}</p>
        {latency !== null && <p>{t('Last browser inference: {ms} ms', { ms: latency.toLocaleString(locale, { maximumFractionDigits: 2 }) })}</p>}
      </section>
      <section className="dash-panel cost-panel">
        <h2><Banknote size={21} /> {t('Operating cost simulator')}</h2>
        <p>{t('Estimate monthly care funding on a static edge free tier.')}</p>
        <div className="cost-controls">
          <label>{t('Monthly visitors')}<input type="number" min="0" value={visitors} onChange={event => setVisitors(event.target.value)} /></label>
          <label>{t('Conversion to sponsorship (%)')}<input type="number" min="0" max="100" step="0.1" value={conversion} onChange={event => setConversion(event.target.value)} /></label>
          <label>{t('Average sponsorship (RM)')}<input type="number" min="0" step="0.01" value={average} onChange={event => setAverage(event.target.value)} /></label>
        </div>
        <dl className="cost-lines"><div><dt>{t('Static Edge hosting')}</dt><dd>{t('US$0 / month')}</dd></div><div><dt>{t('ML inference · bundled JSON + JavaScript')}</dt><dd>{t('US$0.00 / 1,000 visitors')}</dd></div><div className="projected" aria-live="polite"><dt>{t('Estimated monthly care funding')}</dt><dd>{formatRM(projected)}</dd></div></dl>
        <dl className="cost-lines">
          {fundingScenarios.map(scenario => <div key={scenario.label}>
            <dt>{t(scenario.label)} · {scenario.conversion}% × {formatRM(scenario.average)}</dt>
            <dd>{formatRM(monthlyUsers * scenario.conversion / 100 * scenario.average)}</dd>
          </div>)}
          <div><dt>{t('Shared ledger pilot budget (planned)')}</dt><dd>{t('US$0–5 / month')}</dd></div>
        </dl>
        <p className="cost-note">{t('Care funding goes to rescuers in the simulation. The estimate assumes the deployment stays within the hosting free tier.')}</p>
        <PilotEconomics gross={projected} contributions={contributions} />
      </section>
      <PayoutReview />
    </div>
  </main>
}
