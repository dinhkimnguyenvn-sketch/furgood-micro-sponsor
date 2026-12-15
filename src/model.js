import model from './model.json' with { type: 'json' }
import samplePets from './pets.json' with { type: 'json' }

export function evaluatePet({ age, kind, vaccination, injury, stay, ...listing }) {
  const details = model.listingKeys.map(key => {
    const value = listing[key]
    return value == null || value === '' ? undefined : Number(value)
  })
  const enhanced = details.some(Number.isFinite)
  const input = [
    age,
    kind === 'Cat' ? 2 : 1,
    vaccination === 2 ? 1 : vaccination === 0 ? 2 : 3,
    injury + 1,
    ...details,
  ]
  const trees = enhanced ? model.trees : model.baselineTrees
  const rawScore = trees.reduce((sum, tree) => {
    let node = 0
    while (node >= 0) {
      const value = input[tree.features[node]]
      if (!Number.isFinite(value)) node = tree.missing[node]
      else node = value <= tree.thresholds[node] ? tree.left[node] : tree.right[node]
    }
    return sum + tree.leaves[~node]
  }, 0)
  const probability = 1 / (1 + Math.exp(-rawScore))
  const risk = Math.round(100 * probability)
  const basket = [
    { id: 'essentials', title: age < 12 ? 'Kitten / puppy care' : 'Deworming treatment', price: age < 12 ? 8 : 10, icon: 'pill' },
    { id: 'food', title: age < 12 ? 'Kitten / puppy food' : 'One week of food', price: age < 12 ? 18 : 25, icon: 'food' },
    injury >= 2
      ? { id: 'vet', title: 'Injury examination', price: 50, icon: 'vet' }
      : vaccination < 2
        ? { id: 'vet', title: 'Vaccination visit', price: 40, icon: 'vet' }
        : { id: 'vet', title: injury === 1 && (stay >= 90 || risk >= 60) ? 'Follow-up vet visit' : 'Wellness check-up', price: 35, icon: 'vet' },
  ]
  return { risk, basket, probability, enhanced }
}

export const pets = samplePets
export const modelEvaluation = model.evaluation
