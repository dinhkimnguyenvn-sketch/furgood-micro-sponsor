import model from './model.json' with { type: 'json' }
import samplePets from './pets.json' with { type: 'json' }
import careCalibration from './care-calibration.json' with { type: 'json' }

const projection = model.textProjection
const termIndices = new Map(projection.terms.map((term, index) => [term, index]))
const excludedTerms = new Set(projection.excluded)
const lexical = model.lexicalModel
const lexicalIndices = new Map(lexical.terms.map((term, index) => [term, index]))

function tfidf(tokens, indices, idf) {
  const counts = new Map()
  for (const token of tokens) {
    const index = indices.get(token)
    if (index !== undefined) counts.set(index, (counts.get(index) ?? 0) + 1)
  }
  const weights = [...counts].sort(([a], [b]) => a - b)
    .map(([index, count]) => [index, (1 + Math.log(count)) * idf[index]])
  const norm = Math.sqrt(weights.reduce((total, [, weight]) => total + weight * weight, 0))
  return weights.map(([index, weight]) => [index, weight / norm])
}

function descriptionFeatures(tokens) {
  const features = Array(projection.basis[0].length).fill(0)
  for (const [index, weight] of tfidf(tokens, termIndices, projection.idf)) {
    for (const [axis, coefficient] of projection.basis[index].entries()) features[axis] += weight * coefficient
  }
  return features.map(value => Math.round(value * 1e7) / 1e7)
}

function sigmoid(value) {
  return 1 / (1 + Math.exp(-value))
}

function calibratedCareRisk(probability) {
  const p = Math.min(1 - 1e-12, Math.max(1e-12, probability))
  return sigmoid(careCalibration.slope * Math.log(p / (1 - p)) + careCalibration.intercept)
}

function predictTrees(trees, input) {
  const score = trees.reduce((sum, tree) => {
    let node = 0
    while (node >= 0) {
      const value = input[tree.features[node]]
      if (!Number.isFinite(value)) node = tree.missing[node]
      else node = value <= tree.thresholds[node] ? tree.left[node] : tree.right[node]
    }
    return sum + tree.leaves[~node]
  }, 0)
  return sigmoid(score)
}

function predictWithText(input, description) {
  const tokens = (description.normalize('NFKC').toLowerCase().match(/[a-z][a-z0-9]+|[\u3400-\u9fff]/g) ?? [])
    .filter(token => !excludedTerms.has(token))
  const [tabularWeight, svdWeight, lexicalWeight] = model.blend
  let probability = tabularWeight ? tabularWeight * predictTrees(model.tabularTrees, input) : 0
  if (svdWeight) probability += svdWeight * predictTrees(model.trees, [...input, ...descriptionFeatures(tokens)])
  if (lexicalWeight) {
    const terms = [...tokens, ...tokens.slice(1).map((token, index) => tokens[index] + ' ' + token)]
    const score = tfidf(terms, lexicalIndices, lexical.idf)
      .reduce((sum, [index, weight]) => sum + weight * lexical.weights[index], lexical.intercept)
    probability += lexicalWeight * sigmoid(score)
  }
  return probability
}

export function evaluatePet({ age, kind, vaccination, injury, stay, description = '', useTextModel, ...listing }) {
  const text = description.trim()
  const withText = useTextModel ?? text.length > 0
  if (withText && listing.descriptionLength == null) listing.descriptionLength = [...text].length
  const details = model.listingKeys.map(key => {
    const value = listing[key]
    return value == null || value === '' ? undefined : Number(value)
  })
  const enhanced = withText || details.some(Number.isFinite)
  const mode = withText ? 'text' : enhanced ? 'tabular' : 'basic'
  const input = [
    age,
    kind === 'Cat' ? 2 : 1,
    vaccination === 2 ? 1 : vaccination === 0 ? 2 : 3,
    injury + 1,
    ...details,
  ]
  const probability = withText
    ? predictWithText(input, description)
    : predictTrees(enhanced ? model.tabularTrees : model.baselineTrees, input)
  const risk = Math.round(100 * probability)
  const careProbability = enhanced ? calibratedCareRisk(withText ? predictTrees(model.tabularTrees, input) : probability) : null
  const fosterReason = injury >= 2 ? 'injury' : stay >= 30 ? 'stay'
    : careProbability !== null && careProbability >= 0.65 ? 'risk' : null
  const fosterDays = fosterReason ? 30 : 7
  const weeklyFood = age < 12 ? 18 : 25
  const fosterBudget = fosterDays === 7 ? weeklyFood : Math.ceil(weeklyFood * fosterDays / 7 / 5) * 5
  const basket = [
    { id: 'essentials', title: age < 12 ? 'Kitten / puppy care' : 'Deworming treatment', price: age < 12 ? 8 : 10, icon: 'pill' },
    {
      id: 'food',
      title: fosterDays === 30 ? '30-day foster care contribution' : age < 12 ? 'Kitten / puppy food' : 'One week of food',
      price: fosterDays === 30 ? fosterBudget : weeklyFood,
      icon: 'food',
    },
    injury >= 2
      ? { id: 'vet', title: 'Injury examination', price: 50, icon: 'vet' }
      : vaccination < 2
        ? { id: 'vet', title: 'Vaccination visit', price: 40, icon: 'vet' }
        : { id: 'vet', title: injury === 1 && (stay >= 90 || risk >= 60) ? 'Follow-up vet visit' : 'Wellness check-up', price: 35, icon: 'vet' },
  ]
  return { risk, basket, probability, mode, careProbability, fosterReason, fosterDays, fosterBudget }
}

export const pets = samplePets
export const modelEvaluation = model.evaluation
