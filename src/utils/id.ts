let counter = 0
// Stable unique id without Date.now/Math.random dependence concerns.
export function uid(prefix = 'p'): string {
  counter += 1
  return `${prefix}_${counter.toString(36)}_${performance.now().toString(36).replace('.', '')}`
}
