import React, { useState } from 'react'
import { useLanguage } from './i18n'

const assumptions = [
  ['feeRate', 'Payment fee (%)', 2, 100],
  ['fixedFee', 'Fixed fee per contribution (RM)', 0.5, 1000],
  ['refundRate', 'Refunded share of funding (%)', 3, 100],
  ['claims', 'Payout claims per month', 5, 100000],
  ['minutes', 'Review minutes per claim', 8, 600],
  ['hourly', 'Reviewer cost (RM/hour)', 30, 10000],
  ['hosting', 'Hosting and ledger per month (RM)', 22.5, 100000],
]

export default function PilotEconomics({ gross, contributions }) {
  const { t, formatRM } = useLanguage()
  const [values, setValues] = useState(() => Object.fromEntries(assumptions.map(([key, , value]) => [key, String(value)])))
  const amounts = Object.fromEntries(assumptions.map(([key, , , max]) => [key, Math.min(max, Math.max(0, Number(values[key]) || 0))]))
  const provider = gross * amounts.feeRate / 100 + contributions * amounts.fixedFee
  const refunds = gross * amounts.refundRate / 100
  const review = amounts.claims * amounts.minutes * amounts.hourly / 60
  const forCare = gross - refunds
  const operations = amounts.hosting + review + provider
  return <details className="pilot-economics">
    <summary>{t('Pilot fees, refunds and review time')}</summary>
    <p>{t('Illustrative inputs. The plan assumes a sponsor covers fees and operating costs separately from care funds. Fees are charged on all contributions, including those later refunded.')}</p>
    <div className="cost-controls">
      {assumptions.map(([key, label, , max]) => <label key={key}>{t(label)}<input type="number" min="0" max={max} step={key === 'claims' ? '1' : '0.01'} value={values[key]} onChange={event => setValues(previous => ({ ...previous, [key]: event.target.value }))} /></label>)}
    </div>
    <dl className="cost-lines" aria-live="polite">
      <div><dt>{t('Expected refunds')}</dt><dd>{formatRM(refunds)}</dd></div>
      <div><dt>{t('Estimated provider fees')}</dt><dd>{formatRM(provider)}</dd></div>
      <div><dt>{t('Estimated review labour')}</dt><dd>{formatRM(review)}</dd></div>
      <div className="projected"><dt>{t('Sponsor budget needed for operations')}</dt><dd>{formatRM(operations)}</dd></div>
      <div className="projected"><dt>{t('Care funding after refunds')}</dt><dd>{formatRM(forCare)}</dd></div>
    </dl>
  </details>
}
