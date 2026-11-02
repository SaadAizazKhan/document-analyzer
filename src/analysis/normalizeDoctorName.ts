/**
 * Normalizes doctor names according to business specifications:
 * - Convert to uppercase
 * - Remove prefixes (DR, DR., DOCTOR, D R)
 * - Remove punctuation and special characters
 * - Normalize multiple spaces to single space and trim
 */
export function normalizeDoctorName(rawName: string | undefined | null): string {
  if (!rawName) return '';

  let name = String(rawName).trim().toUpperCase();

  // Remove common medical title and honorific prefixes (DR, MR, MRS, MS, MISS, PROF) at start of string or words
  name = name.replace(/^(DR\.?|DOCTOR|D\.R\.?|MR\.?|MRS\.?|MS\.?|MISS|PROF\.?)\s+/i, '');
  name = name.replace(/\b(DR\.?|DOCTOR|MR\.?|MRS\.?|MS\.?|PROF\.?)\b/gi, '');

  // Replace special characters and punctuation with spaces
  name = name.replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?"'\[\]]/g, ' ');

  // Collapse multiple whitespaces
  name = name.replace(/\s+/g, ' ').trim();

  return name;
}

/**
 * Normalizes hospital or institution names for matching
 */
export function normalizeHospitalName(rawHospital: string | undefined | null): string {
  if (!rawHospital) return '';

  let hosp = String(rawHospital).trim().toUpperCase();
  hosp = hosp.replace(/[.,\/#!$%\^&\*;:{}=\-_`~()?"'\[\]]/g, ' ');
  hosp = hosp.replace(/\s+/g, ' ').trim();

  // Normalize common hospital abbreviations
  hosp = hosp.replace(/\bHOSP\b/g, 'HOSPITAL');
  hosp = hosp.replace(/\bSGRH\b/g, 'SIR GANGARAM HOSPITAL');
  hosp = hosp.replace(/\bDHLI\b/g, 'DELHI HEART');
  hosp = hosp.replace(/\bLISIE\b/g, 'LISSIE');
  hosp = hosp.replace(/\bMCH\b/g, 'MEDICAL COLLEGE HOSPITAL');
  hosp = hosp.replace(/\bMEDICAL COLLEGE\b/g, 'MEDICAL COLLEGE HOSPITAL');
  return hosp;
}

/**
 * Normalizes city names
 */
export function normalizeCityName(rawCity: string | undefined | null): string {
  if (!rawCity) return '';
  return String(rawCity).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}
