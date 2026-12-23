/** The name typed in "Booked by" and in the attendance record, remembered on this device only. Never used for a signature. */
const key = "stagebook-employee";

export function deviceName() {
  try { return localStorage.getItem(key) || ""; } catch { return ""; }
}

export function rememberDeviceName(name: string) {
  try { if (name.trim()) localStorage.setItem(key, name.trim()); } catch { /* Only a convenience. */ }
}
