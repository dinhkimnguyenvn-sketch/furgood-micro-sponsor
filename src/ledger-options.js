export function careOptions(pet, remaining, itemTotals = {}) {
  return pet.basket.map(item => {
    const balance = Math.max(0, item.price - (itemTotals[item.id] ?? 0))
    const price = Math.max(0, Math.min(balance, 10, remaining))
    return { ...item, price, fullPrice: item.price, balance, partial: price < balance, funding: 'share' }
  })
}

export function fullCareOption(item) {
  return { ...item, price: item.balance, partial: false, funding: 'full' }
}
