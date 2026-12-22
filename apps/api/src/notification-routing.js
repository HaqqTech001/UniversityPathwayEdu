export function notificationAudience(key='') {
  return /guardian/i.test(key) ? 'guardian' : /^staff-email-/i.test(key) ? 'staff' : 'student';
}

export function staffEmailAction({key='',text='',adminAppUrl=''}) {
  const adminOrigin=String(adminAppUrl||'').trim().replace(/\/+$/,'');
  const base=adminOrigin.startsWith('https://')?adminOrigin:'https://pathway-admin-portal.onrender.com';
  const referenceMatch=/Application reference:\s*([A-Z0-9-]+)/i.exec(text);
  const receiptMatch=/application-payment-receipt:([0-9a-f-]{36})/i.exec(key);
  if(receiptMatch) return {
    actionUrl:base+'/#finance?kind=application&receiptId='+encodeURIComponent(receiptMatch[1])+(referenceMatch?'&reference='+encodeURIComponent(referenceMatch[1]):''),
    actionLabel:'Review payment receipt'
  };
  if(/staff-email-.*application/i.test(key)) return {
    actionUrl:base+'/#students'+(referenceMatch?'?reference='+encodeURIComponent(referenceMatch[1]):''),
    actionLabel:'Review application'
  };
  return null;
}
