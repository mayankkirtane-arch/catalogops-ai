export function supportEmail() {
  const email=process.env.SUPPORT_EMAIL?.trim();
  return email && /^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email) && email.length<=254 ? email : undefined;
}

export function operatorName() {
  return process.env.OPERATOR_NAME?.trim().slice(0,150) || undefined;
}
