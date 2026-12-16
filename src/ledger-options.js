export function careOptions(pet, remaining) {
  return pet.basket.map(item => {
    const price = remaining > 0 ? Math.min(item.price, 10, remaining) : Math.min(item.price, 10)
    return { ...item, price, fullPrice: item.price, partial: price < item.price, funding: 'share' }
  })
}

export function fullCareOption(item) {
  return { ...item, price: item.fullPrice, partial: false, funding: 'full' }
}
