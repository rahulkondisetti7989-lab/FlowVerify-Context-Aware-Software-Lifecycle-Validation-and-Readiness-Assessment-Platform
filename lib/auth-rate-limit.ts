const requests = new Map<string, number[]>()
const windowMs = 15 * 60 * 1000
const maximumRequests = 3

export function allowPasswordResetRequest(email: string) {
  const key = email.trim().toLowerCase()
  const now = Date.now()
  const recent = (requests.get(key) ?? []).filter((timestamp) => now - timestamp < windowMs)
  if (recent.length >= maximumRequests) {
    requests.set(key, recent)
    return false
  }
  recent.push(now)
  requests.set(key, recent)
  return true
}
