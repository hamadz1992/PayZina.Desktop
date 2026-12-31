export function supportMessage({ storeName, storeId }) {
  const name = String(storeName || '').replace(/[\s\u202a-\u202e\u2066-\u2069]+/g, ' ').trim();
  return [
    'السلام عليكم، نسيت كلمة المرور وأحتاج إلى مساعدة للدخول إلى PayZina.',
    'اسم المحل — ' + (name || 'غير محدد'),
    'معرّف المتجر — ' + (storeId || 'لم يُسجّل المتجر بعد')
  ].join('\n');
}

export function whatsappUrl(identity, number) {
  const phone = String(number || '213541447949').replace(/^\+/, '');
  if (!/^[1-9]\d{7,14}$/.test(phone)) throw new Error('Invalid support number');
  return 'https://wa.me/' + phone + '?text=' + encodeURIComponent(supportMessage(identity));
}
