import {
  getCountries,
  getCountryCallingCode,
  isPossiblePhoneNumber,
  parsePhoneNumberFromString,
  type CountryCode,
} from 'libphonenumber-js/min'

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' })

export type Country = { iso: CountryCode; name: string; code: string }

/** Every country with its calling code, like { iso: 'IN', name: 'India', code: '+91' }. */
export const COUNTRIES: Country[] = getCountries()
  .map((iso) => ({
    iso,
    name: regionNames.of(iso) ?? iso,
    code: `+${getCountryCallingCode(iso)}`,
  }))
  .sort((a, b) => a.name.localeCompare(b.name))

export const DEFAULT_COUNTRY: CountryCode = 'IN'

// Several countries share a code (+1 is the US and Canada). When we only know the code, pick one of these.
const PREFERRED: CountryCode[] = ['IN', 'US', 'GB', 'AU', 'RU', 'IT', 'NO', 'FR', 'MA']

/** Splits "+91 98765 43210" into its country and number. A phone saved without a code gets the default. */
export function splitPhone(phone: string): { country: CountryCode; number: string } {
  const text = phone.trim()
  const match = /^(\+(\d{1,3}))(?:\s+|$)/.exec(text)
  if (match) {
    const code = match[1]
    const sameCode = COUNTRIES.filter((c) => c.code === code)
    if (sameCode.length > 0) {
      const guessed = parsePhoneNumberFromString(text)?.country
      const country =
        sameCode.find((c) => c.iso === guessed) ??
        sameCode.find((c) => PREFERRED.includes(c.iso)) ??
        sameCode[0]!
      return { country: country.iso, number: text.slice(match[0].length).trim() }
    }
  }
  return { country: DEFAULT_COUNTRY, number: text }
}

/** Puts the code and number together. No number means no phone, so "required" still works. */
export function joinPhone(country: CountryCode, number: string): string {
  const digits = number.trim()
  return digits ? `+${getCountryCallingCode(country)} ${digits}` : ''
}

/** Phone with its code written out, for showing a saved phone that had none. */
export function withCountryCode(phone: string): string {
  const { country, number } = splitPhone(phone)
  return joinPhone(country, number)
}

/** True when the number has a sensible length for its country and only phone characters. */
export function isValidPhone(phone: string): boolean {
  return /^[+\d\s()-]+$/.test(phone) && isPossiblePhoneNumber(phone)
}
