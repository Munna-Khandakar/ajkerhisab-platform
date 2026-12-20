const escapeHtml = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

const copy = {
  en: {
    subject: 'Your AjkerHisab sign-in link',
    intro: 'Use this link to sign in to AjkerHisab. It expires in 10 minutes and can be used once.',
    button: 'Sign in to AjkerHisab',
    ignore:
      'If you didn’t ask to sign in, you can ignore this email. Nobody can sign in without this link.',
  },
  bn: {
    subject: 'আজকের হিসাব-এ সাইন ইন করার লিংক',
    intro:
      'আজকের হিসাব-এ সাইন ইন করতে এই লিংকটি ব্যবহার করুন। লিংকটি ১০ মিনিটের মধ্যে একবারই ব্যবহার করা যাবে।',
    button: 'সাইন ইন করুন',
    ignore:
      'আপনি সাইন ইন করতে না চাইলে ইমেইলটি উপেক্ষা করুন। এই লিংক ছাড়া কেউ সাইন ইন করতে পারবে না।',
  },
} as const;

export function magicLinkEmail(url: string, locale: 'en' | 'bn') {
  const c = copy[locale];
  const safeUrl = escapeHtml(url);
  return {
    subject: c.subject,
    text: `${c.intro}\n\n${url}\n\n${c.ignore}\n\nAjkerHisab — আজকের হিসাব, আগামীর সঞ্চয়।`,
    html: `<!doctype html><html lang="${locale}"><body style="font-family:Manrope,'Noto Sans Bengali',Arial,sans-serif;color:#20322a;background:#edf4ee;padding:24px">
<div style="max-width:480px;margin:auto;background:#fff;border-radius:18px;padding:28px">
<p style="font-size:20px;font-weight:800;margin:0 0 16px">Ajker<span style="color:#14815b">Hisab</span></p>
<p>${escapeHtml(c.intro)}</p>
<p style="margin:24px 0"><a href="${safeUrl}" style="background:#123b2f;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:700">${escapeHtml(c.button)}</a></p>
<p style="font-size:12px;color:#5d7065">${escapeHtml(c.ignore)}</p>
</div></body></html>`,
  };
}
