export function validIsin(id: string) {
  if (!/^[A-Z]{2}[A-Z0-9]{9}\d$/.test(id)) return false
  // ISO 6166: expand letters to 10…35, then check the full number with Luhn.
  const digits = id.replace(/[A-Z]/g, (c) => String(parseInt(c, 36)))
  let sum = 0
  for (let i = 0; i < digits.length; i++) {
    const n = Number(digits[digits.length - 1 - i]) * (i % 2 ? 2 : 1)
    sum += n > 9 ? n - 9 : n
  }
  return sum % 10 === 0
}
