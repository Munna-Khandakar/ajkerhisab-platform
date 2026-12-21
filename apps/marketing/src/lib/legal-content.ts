import type { Locale } from '@ajkerhisab/i18n';

export function legalContent(kind: 'privacy' | 'terms', locale: Locale) {
  const l = (en: string, bn: string) => (locale === 'bn' ? bn : en);
  const privacy = kind === 'privacy';
  return {
    title: privacy ? l('Privacy notice', 'গোপনীয়তার নোটিশ') : l('Terms of use', 'ব্যবহারের শর্ত'),
    sections: privacy
      ? [
          [
            l('Public website and calculators', 'পাবলিক ওয়েবসাইট ও ক্যালকুলেটর'),
            l(
              'The landing page contains fictional account examples. Public calculator inputs and results are processed in your browser. The calculators do not send these amounts to our server, store them between visits, or attach them to analytics. Printing or downloading a result creates a copy on your own device.',
              'ল্যান্ডিং পেজে কাল্পনিক অ্যাকাউন্টের নমুনা দেখানো হয়। পাবলিক ক্যালকুলেটরের তথ্য ও ফলাফল আপনার ব্রাউজারেই হিসাব করা হয়। ক্যালকুলেটর এসব পরিমাণ সার্ভারে পাঠায় না, পরবর্তী ভিজিটের জন্য সংরক্ষণ করে না বা অ্যানালিটিকসে যুক্ত করে না। ফলাফল প্রিন্ট বা ডাউনলোড করলে আপনার ডিভাইসে একটি কপি তৈরি হয়।',
            ),
          ],
          [
            l('Preferences and hosting', 'পছন্দ ও হোস্টিং'),
            l(
              'Your theme preference is stored locally in your browser. Fonts and page images are served with the website. Hosting infrastructure may process request information such as IP addresses and access logs; the provider, fields and retention period must be confirmed before this notice becomes effective.',
              'থিমের পছন্দ আপনার ব্রাউজারে স্থানীয়ভাবে রাখা হয়। ফন্ট ও ছবি ওয়েবসাইট থেকেই আসে। হোস্টিং ব্যবস্থা আইপি ঠিকানা ও অ্যাক্সেস লগের মতো অনুরোধের তথ্য প্রক্রিয়া করতে পারে; এই নোটিশ কার্যকর করার আগে সেবাদাতা, তথ্যের ধরন ও সংরক্ষণের সময় নিশ্চিত করতে হবে।',
            ),
          ],
          [
            l('When you open a workspace', 'ওয়ার্কস্পেস ব্যবহার করলে'),
            l(
              'The signed-in application is separate from the public calculators. It uses account and profile information, authentication sessions, workspace membership, and the financial records you choose to enter. Operational emails support sign-in. The final notice must identify the hosting, email and other service providers, processing locations, retention periods and any applicable transfer arrangements.',
              'সাইন ইন করা অ্যাপ্লিকেশন পাবলিক ক্যালকুলেটর থেকে আলাদা। এতে অ্যাকাউন্ট ও প্রোফাইলের তথ্য, সাইন ইন সেশন, ওয়ার্কস্পেসের সদস্যপদ এবং আপনার দেওয়া আর্থিক রেকর্ড ব্যবহৃত হয়। সাইন ইনের কাজে ইমেইল পাঠানো হয়। চূড়ান্ত নোটিশে হোস্টিং, ইমেইল ও অন্যান্য সেবাদাতা, তথ্য প্রক্রিয়ার স্থান, সংরক্ষণের সময় এবং প্রযোজ্য তথ্য স্থানান্তরের ব্যবস্থা উল্লেখ করতে হবে।',
            ),
          ],
          [
            l('Access, export and deletion', 'তথ্য দেখা, রপ্তানি ও মুছে ফেলা'),
            l(
              'The application provides account settings for data export, active sessions and account deletion. Deletion requires recent authentication. The final policy must explain the deletion timeline, backup expiry, any justified retention exceptions and how to contact the operator about a data request.',
              'অ্যাপ্লিকেশনের সেটিংসে তথ্য রপ্তানি, সক্রিয় সেশন ও অ্যাকাউন্ট মুছে ফেলার ব্যবস্থা রয়েছে। মুছে ফেলার জন্য সাম্প্রতিক সাইন ইন প্রয়োজন। চূড়ান্ত নীতিতে তথ্য মুছে ফেলার সময়, ব্যাকআপের মেয়াদ, সংরক্ষণের যুক্তিসঙ্গত ব্যতিক্রম এবং তথ্যসংক্রান্ত অনুরোধের যোগাযোগের পদ্ধতি ব্যাখ্যা করতে হবে।',
            ),
          ],
        ]
      : [
          [
            l('What AjkerHisab provides', 'আজকের হিসাব কী দেয়'),
            l(
              'AjkerHisab is a personal finance recordkeeping and planning service for Bangladesh. Public calculators can be used without an account. Features labelled Coming Soon are planned and are not available yet. This release does not provide payments, banking, lending, billing or a paid subscription.',
              'আজকের হিসাব বাংলাদেশের জন্য ব্যক্তিগত অর্থের রেকর্ড ও পরিকল্পনার সেবা। পাবলিক ক্যালকুলেটর অ্যাকাউন্ট ছাড়াই ব্যবহার করা যায়। শীঘ্রই আসছে লেখা ফিচারগুলো পরিকল্পনাধীন; এখনো চালু হয়নি। এই সংস্করণে পেমেন্ট, ব্যাংকিং, ঋণদান, বিলিং বা অর্থের বিনিময়ে সাবস্ক্রিপশন দেওয়া হয় না।',
            ),
          ],
          [
            l('Your account and records', 'আপনার অ্যাকাউন্ট ও রেকর্ড'),
            l(
              'Use your own account and review the records you enter. Keep sign-in access secure and use the session controls if access is no longer trusted. Do not use the service to access someone else’s workspace or submit unlawful content. Eligibility requirements and any business-use restrictions need operator approval before publication.',
              'নিজের অ্যাকাউন্ট ব্যবহার করুন এবং দেওয়া রেকর্ড যাচাই করুন। সাইন ইনের প্রবেশাধিকার সুরক্ষিত রাখুন; কোনো সেশন বিশ্বস্ত না থাকলে সেশন নিয়ন্ত্রণ ব্যবহার করুন। অন্যের ওয়ার্কস্পেসে প্রবেশ বা বেআইনি বিষয়বস্তু দেওয়ার জন্য সেবা ব্যবহার করবেন না। ব্যবহারকারীর যোগ্যতা ও ব্যবসায়িক ব্যবহারের শর্ত প্রকাশের আগে পরিচালকের অনুমোদন প্রয়োজন।',
            ),
          ],
          [
            l('Calculator assumptions', 'ক্যালকুলেটরের শর্ত'),
            l(
              'Calculator results are planning estimates based on your inputs and the assumptions displayed with each tool. A loan estimate is not a lender quote. A tax estimate is not a filed return or a determination by the tax authority. Review the rule version, exclusions and your circumstances before relying on a result. Public results are not posted to a financial ledger.',
              'ক্যালকুলেটরের ফলাফল আপনার দেওয়া তথ্য ও টুলে দেখানো শর্ত অনুযায়ী পরিকল্পনার আনুমানিক হিসাব। ঋণের হিসাব ঋণদাতার প্রস্তাব নয়। আয়করের হিসাব দাখিল করা রিটার্ন বা কর কর্তৃপক্ষের সিদ্ধান্ত নয়। ফলাফল ব্যবহারের আগে নিয়মের সংস্করণ, বাদ দেওয়া বিষয় ও নিজের পরিস্থিতি যাচাই করুন। পাবলিক ফলাফল আর্থিক খতিয়ানে যুক্ত হয় না।',
            ),
          ],
          [
            l('Terms awaiting approval', 'অনুমোদনের অপেক্ষায় থাকা শর্ত'),
            l(
              'The operator’s identity and contact, effective date, eligibility, service changes, account closure, intellectual property, responsibility and dispute provisions must be reviewed and approved before these terms take effect. This draft intentionally does not invent those provisions.',
              'পরিচালকের পরিচয় ও যোগাযোগ, কার্যকর হওয়ার তারিখ, ব্যবহারকারীর যোগ্যতা, সেবার পরিবর্তন, অ্যাকাউন্ট বন্ধ, মেধাস্বত্ব, দায়বদ্ধতা ও বিরোধসংক্রান্ত শর্ত কার্যকর হওয়ার আগে পর্যালোচনা ও অনুমোদন করতে হবে। এসব বিষয়ে এই খসড়ায় অনুমানভিত্তিক শর্ত দেওয়া হয়নি।',
            ),
          ],
        ],
  };
}
