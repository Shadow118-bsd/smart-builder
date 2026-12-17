// Keep the same estimated load in compatibility checks and scoring.
export function sumAddonsWatts(addons: ReadonlyArray<{ component: { category: string }; quantity: number }> = []) {
  return addons.reduce((sum, { component, quantity }) => {
    const watts = component.category === 'HDD' ? 8 : component.category === 'CASE_FAN' ? 3 :
      component.category === 'EXPANSION_CARD' ? 10 : 0;
    return sum + watts * Math.max(1, quantity);
  }, 0);
}
