import { AssignedDoctor, MatchEvaluation, MatchStatus, NormalizedActivity } from '../types/analyzer';
import { normalizeDoctorName, normalizeHospitalName, normalizeCityName } from './normalizeDoctorName';
import { checkNonDoctorActivity } from './nonDoctorDetector';

/**
 * Calculates Sorensen-Dice coefficient between two strings based on bigrams (0 to 1)
 */
function diceCoefficient(s1: string, s2: string): number {
  if (!s1 || !s2) return 0;
  if (s1 === s2) return 1.0;
  if (s1.length < 2 || s2.length < 2) {
    return s1 === s2 ? 1.0 : 0;
  }

  const bigrams1 = new Map<string, number>();
  for (let i = 0; i < s1.length - 1; i++) {
    const bigram = s1.substring(i, i + 2);
    bigrams1.set(bigram, (bigrams1.get(bigram) || 0) + 1);
  }

  let intersection = 0;
  for (let i = 0; i < s2.length - 1; i++) {
    const bigram = s2.substring(i, i + 2);
    const count = bigrams1.get(bigram) || 0;
    if (count > 0) {
      bigrams1.set(bigram, count - 1);
      intersection++;
    }
  }

  return (2.0 * intersection) / (s1.length - 1 + s2.length - 1);
}

/**
 * Calculates Levenshtein distance between two strings
 */
function levenshteinDistance(a: string, b: string): number {
  const an = a ? a.length : 0;
  const bn = b ? b.length : 0;
  if (an === 0) return bn;
  if (bn === 0) return an;

  const matrix = Array.from({ length: bn + 1 }, (_, i) => [i]);
  for (let j = 0; j <= an; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= bn; i++) {
    for (let j = 1; j <= an; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          matrix[i][j - 1] + 1,     // insertion
          matrix[i - 1][j] + 1      // deletion
        );
      }
    }
  }

  return matrix[bn][an];
}

/**
 * Computes string similarity percentage (0 - 100) combining Levenshtein and Dice
 */
export function calculateStringSimilarity(str1: string, str2: string): number {
  if (!str1 || !str2) return 0;
  if (str1 === str2) return 100;

  const dice = diceCoefficient(str1, str2) * 100;
  const maxLen = Math.max(str1.length, str2.length);
  const levDist = levenshteinDistance(str1, str2);
  const levScore = Math.max(0, (1 - levDist / maxLen) * 100);

  // Check token permutation (e.g. "UDIT GADHVI" vs "GADHVI UDIT")
  const tokens1 = str1.split(' ').filter(Boolean).sort().join(' ');
  const tokens2 = str2.split(' ').filter(Boolean).sort().join(' ');
  if (tokens1 === tokens2) {
    return 98;
  }

  // Blended score
  return Math.round(0.6 * dice + 0.4 * levScore);
}

export function determineMatchStatus(score: number): MatchStatus {
  if (score >= 95) return 'Strong';
  if (score >= 85) return 'Good';
  if (score >= 70) return 'Review Required';
  return 'Unmatched';
}

/**
 * Matches an individual doctor candidate name against assigned doctors list
 */
export function matchDoctorCandidateName(
  candidateName: string,
  hospitalName: string,
  cityName: string,
  assignedDoctors: AssignedDoctor[]
): {
  matchedDoctor: AssignedDoctor | null;
  score: number;
  status: MatchStatus;
  matchLevel: 'Level 1: Exact' | 'Level 2: Hospital' | 'Level 3: City' | 'Level 4: Fuzzy' | 'Unmatched';
  reason: string;
} {
  const normCandidate = normalizeDoctorName(candidateName);
  if (!normCandidate) {
    return {
      matchedDoctor: null,
      score: 0,
      status: 'Unmatched',
      matchLevel: 'Unmatched',
      reason: 'Empty doctor candidate name',
    };
  }

  const dailyHosp = normalizeHospitalName(hospitalName);
  const dailyCity = normalizeCityName(cityName);

  // Level 1: Check Exact Normalized Name match
  const exactNameMatches = assignedDoctors.filter(d => d.normalizedName === normCandidate);
  if (exactNameMatches.length === 1) {
    return {
      matchedDoctor: exactNameMatches[0],
      score: 100,
      status: 'Strong',
      matchLevel: 'Level 1: Exact',
      reason: 'Exact normalized doctor name match',
    };
  } else if (exactNameMatches.length > 1) {
    // Disambiguate by Hospital (supports multi-hospital cells and spelling variations like Medipules vs Medipulse)
    const withHosp = exactNameMatches.filter(d => {
      const dh = normalizeHospitalName(d.hospital);
      if (!dh || !dailyHosp) return false;
      if (dh === dailyHosp || dailyHosp.includes(dh) || dh.includes(dailyHosp)) return true;
      const dhTokens = dh.split(' ').filter(Boolean);
      const dailyTokens = dailyHosp.split(' ').filter(Boolean);
      return dhTokens.some(t => dailyTokens.some(dt => {
        return dt.includes(t) || t.includes(dt) || calculateStringSimilarity(t, dt) >= 70;
      }));
    });

    if (withHosp.length === 1) {
      return {
        matchedDoctor: withHosp[0],
        score: 98,
        status: 'Strong',
        matchLevel: 'Level 2: Hospital',
        reason: `Name matched master doctor; disambiguated to "${withHosp[0].hospital}" by Hospital`,
      };
    } else if (withHosp.length > 1) {
      return {
        matchedDoctor: withHosp[0],
        score: 96,
        status: 'Strong',
        matchLevel: 'Level 2: Hospital',
        reason: `Name matched master doctor; matched hospital group "${withHosp[0].hospital}"`,
      };
    }

    // Check if dailyCity contains doc.city or doc.city contains dailyCity (e.g. "Dharmpur(surat)", "Nadiad+anand")
    const withCityLoose = exactNameMatches.filter(d => {
      const dc = normalizeCityName(d.city);
      return dailyCity && dc && (dailyCity === dc || dailyCity.includes(dc) || dc.includes(dailyCity));
    });

    // Check if all exact matches point to the same doctor in the same city (e.g. multi-center attachment like Akhil Govil in Jodhpur)
    const allSameDoctorCity = exactNameMatches.every(d =>
      normalizeCityName(d.city) === normalizeCityName(exactNameMatches[0].city)
    );

    if (allSameDoctorCity || withCityLoose.length > 0) {
      const chosen = withCityLoose[0] || exactNameMatches[0];
      return {
        matchedDoctor: chosen,
        score: 95,
        status: 'Strong',
        matchLevel: 'Level 1: Exact',
        reason: allSameDoctorCity
          ? `Exact doctor name match (doctor has multi-center hospital listings in "${chosen.city}")`
          : `Name matched master doctor; disambiguated by Regional City`,
      };
    }
    return {
      matchedDoctor: exactNameMatches[0],
      score: 80,
      status: 'Review Required',
      matchLevel: 'Level 1: Exact',
      reason: 'Multiple master doctors share this name across hospitals/cities',
    };
  }

  // Level 1.5: Smart Token / First-Name / Surname Match (e.g. "Dr Gagan" -> "Gagan Malhotra")
  const candTokens = normCandidate.split(' ').filter(Boolean);
  if (candTokens.length >= 1 && normCandidate.length >= 3) {
    const tokenMatchedDocs = assignedDoctors.filter(doc => {
      const docTokens = doc.normalizedName.split(' ').filter(Boolean);
      const docComp = doc.normalizedName.replace(/\s+/g, '');
      const candComp = normCandidate.replace(/\s+/g, '');
      if (docComp.includes(candComp) || candComp.includes(docComp)) return true;
      if (candTokens.length === 1) {
        const singleToken = candTokens[0];
        return (
          docTokens.includes(singleToken) ||
          docComp.includes(singleToken) ||
          docTokens.some(dt => dt.length >= 4 && (calculateStringSimilarity(singleToken, dt) >= 70 || levenshteinDistance(singleToken, dt) <= 1))
        );
      } else {
        const everyMatch = candTokens.every(
          t =>
            docTokens.includes(t) ||
            docComp.includes(t) ||
            docTokens.some(dt => dt.length >= 4 && (calculateStringSimilarity(t, dt) >= 70 || levenshteinDistance(t, dt) <= 1))
        );
        if (everyMatch) return true;

        // If candidate has additional tokens (e.g. "Dr Manferd Fernando" vs "Dr Manfred")
        return docTokens.every(dt =>
          candTokens.some(t =>
            t === dt ||
            t.includes(dt) ||
            dt.includes(t) ||
            (dt.length >= 5 && (calculateStringSimilarity(t, dt) >= 55 || levenshteinDistance(t, dt) <= 2))
          )
        );
      }
    });

    if (tokenMatchedDocs.length === 1) {
      const singleMatch = tokenMatchedDocs[0];
      const docHosp = normalizeHospitalName(singleMatch.hospital);
      const docCity = normalizeCityName(singleMatch.city);
      const hospMatch = dailyHosp && docHosp && (dailyHosp === docHosp || docHosp.includes(dailyHosp) || dailyHosp.includes(docHosp));
      const cityMatch = dailyCity && docCity && dailyCity === docCity;

      if (hospMatch && cityMatch) {
        return {
          matchedDoctor: singleMatch,
          score: 98,
          status: 'Strong',
          matchLevel: 'Level 2: Hospital',
          reason: `Doctor name "${candidateName}" matched "${singleMatch.rawName}" confirmed by Hospital & City`,
        };
      } else if (hospMatch) {
        return {
          matchedDoctor: singleMatch,
          score: 95,
          status: 'Strong',
          matchLevel: 'Level 2: Hospital',
          reason: `Doctor name "${candidateName}" matched "${singleMatch.rawName}" confirmed by Hospital`,
        };
      } else if (cityMatch) {
        return {
          matchedDoctor: singleMatch,
          score: 92,
          status: 'Good',
          matchLevel: 'Level 3: City',
          reason: `Doctor name "${candidateName}" matched "${singleMatch.rawName}" confirmed by City`,
        };
      } else {
        return {
          matchedDoctor: singleMatch,
          score: 90,
          status: 'Good',
          matchLevel: 'Level 4: Fuzzy',
          reason: `Doctor name "${candidateName}" matched unique assigned doctor "${singleMatch.rawName}" in territory`,
        };
      }
    } else if (tokenMatchedDocs.length > 1) {
      // Disambiguate by string similarity dominance (e.g. "Dr.Srinivas babu" -> "Dr.Srinivasu babu" 92% vs "Dr.Sagarbabu" 40%)
      const scored = tokenMatchedDocs.map(d => ({
        doc: d,
        sim: calculateStringSimilarity(normCandidate, d.normalizedName),
      })).sort((a, b) => b.sim - a.sim);

      if (scored[0].sim >= 80 && (scored.length === 1 || scored[0].sim - (scored[1]?.sim || 0) >= 20)) {
        return {
          matchedDoctor: scored[0].doc,
          score: Math.min(95, scored[0].sim),
          status: 'Strong',
          matchLevel: 'Level 4: Fuzzy',
          reason: `Doctor name "${candidateName}" strongly matched "${scored[0].doc.rawName}" (${scored[0].sim}% similarity)`,
        };
      }

      const withHosp = tokenMatchedDocs.filter(d => {
        const dh = normalizeHospitalName(d.hospital);
        return dailyHosp && dh && (dailyHosp === dh || dh.includes(dailyHosp) || dailyHosp.includes(dh));
      });
      if (withHosp.length === 1) {
        return {
          matchedDoctor: withHosp[0],
          score: 95,
          status: 'Strong',
          matchLevel: 'Level 2: Hospital',
          reason: `Doctor name "${candidateName}" matched multiple doctors; disambiguated to "${withHosp[0].rawName}" by Hospital`,
        };
      }

      const withCity = tokenMatchedDocs.filter(d => {
        const dc = normalizeCityName(d.city);
        return dailyCity && dc && dailyCity === dc;
      });
      if (withCity.length === 1) {
        return {
          matchedDoctor: withCity[0],
          score: 90,
          status: 'Good',
          matchLevel: 'Level 3: City',
          reason: `Doctor name "${candidateName}" matched multiple doctors; disambiguated to "${withCity[0].rawName}" by City`,
        };
      }

      return {
        matchedDoctor: tokenMatchedDocs[0],
        score: 75,
        status: 'Review Required',
        matchLevel: 'Level 4: Fuzzy',
        reason: `Doctor name "${candidateName}" matches multiple assigned doctors (${tokenMatchedDocs.map(d => d.rawName).join(', ')})`,
      };
    }
  }

  // Level 2, 3 & 4: Evaluate fuzzy and contextual match across all assigned doctors
  let bestCandidate: AssignedDoctor | null = null;
  let bestScore = 0;
  let bestLevel: 'Level 2: Hospital' | 'Level 3: City' | 'Level 4: Fuzzy' | 'Unmatched' = 'Unmatched';
  let bestReason = '';

  for (const doc of assignedDoctors) {
    const nameSim = calculateStringSimilarity(normCandidate, doc.normalizedName);
    const docHosp = normalizeHospitalName(doc.hospital);
    const docCity = normalizeCityName(doc.city);

    const hospMatch = dailyHosp && docHosp && (dailyHosp === docHosp || docHosp.includes(dailyHosp) || dailyHosp.includes(docHosp));
    const cityMatch = dailyCity && docCity && dailyCity === docCity;

    let adjustedScore = nameSim;
    let level: 'Level 2: Hospital' | 'Level 3: City' | 'Level 4: Fuzzy' = 'Level 4: Fuzzy';
    let matchDesc = `Fuzzy name match (${nameSim}%)`;

    // Apply contextual boosts if names are closely related
    if (nameSim >= 60) {
      if (hospMatch && cityMatch) {
        adjustedScore = Math.min(100, nameSim + 25);
        level = 'Level 2: Hospital';
        matchDesc = `Fuzzy name (${nameSim}%) confirmed by Hospital & City`;
      } else if (hospMatch) {
        adjustedScore = Math.min(100, nameSim + 22);
        level = 'Level 2: Hospital';
        matchDesc = `Fuzzy name (${nameSim}%) confirmed by Hospital`;
      } else if (cityMatch && nameSim >= 70) {
        adjustedScore = Math.min(100, nameSim + 5);
        level = 'Level 3: City';
        matchDesc = `Fuzzy name (${nameSim}%) confirmed by City`;
      }
    }

    if (adjustedScore > bestScore) {
      bestScore = adjustedScore;
      bestCandidate = doc;
      bestLevel = level;
      bestReason = matchDesc;
    }
  }

  const finalStatus = determineMatchStatus(bestScore);

  if (bestScore >= 85 && bestCandidate) {
    return {
      matchedDoctor: bestCandidate,
      score: bestScore,
      status: finalStatus,
      matchLevel: bestLevel,
      reason: bestReason,
    };
  } else if (bestScore >= 70 && bestCandidate) {
    return {
      matchedDoctor: bestCandidate,
      score: bestScore,
      status: 'Review Required',
      matchLevel: bestLevel,
      reason: `${bestReason} - requires manual confirmation`,
    };
  } else {
    return {
      matchedDoctor: null,
      score: bestScore,
      status: 'Unmatched',
      matchLevel: 'Unmatched',
      reason: bestCandidate
        ? `No sufficient match found (Closest: "${bestCandidate.rawName}", ${bestScore}%)`
        : 'Doctor not found in master assigned list',
    };
  }
}

/**
 * Matches a single daily activity candidate against assigned doctors list
 */
export function matchDailyActivity(
  activity: NormalizedActivity,
  candidateName: string,
  assignedDoctors: AssignedDoctor[]
): MatchEvaluation {
  // If activity is explicitly non-doctor
  if (activity.activityType && activity.activityType !== 'DOCTOR_VISIT') {
    return {
      activityId: activity.id,
      candidateName,
      matchedDoctor: null,
      score: 0,
      status: 'Unmatched',
      matchLevel: 'Non-Doctor Activity',
      reason: `Non-doctor activity (${activity.activityType}: ${activity.originalCustomerText || activity.hospital || activity.product})`,
      isCountedAsVisit: false,
    };
  }

  // Check additional keyword patterns
  const nonDoctorCheck = checkNonDoctorActivity(candidateName);
  if (nonDoctorCheck.isNonDoctor && !nonDoctorCheck.isMultipleDoctors) {
    return {
      activityId: activity.id,
      candidateName,
      matchedDoctor: null,
      score: 0,
      status: 'Unmatched',
      matchLevel: 'Non-Doctor Activity',
      reason: nonDoctorCheck.reason || 'Non-doctor administrative activity',
      isCountedAsVisit: false,
    };
  }

  const result = matchDoctorCandidateName(
    candidateName,
    activity.hospital || '',
    activity.city || '',
    assignedDoctors
  );

  return {
    activityId: activity.id,
    candidateName,
    matchedDoctor: result.matchedDoctor,
    score: result.score,
    status: result.status,
    matchLevel: result.matchLevel,
    reason: result.reason,
    isCountedAsVisit: result.status === 'Strong' || result.status === 'Good',
  };
}
