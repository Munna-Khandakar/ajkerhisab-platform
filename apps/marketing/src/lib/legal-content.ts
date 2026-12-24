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
              'Your browser stores your theme preference. Our application and database share a Contabo server in the European Union. We do not use analytics or external error monitoring. Hosting services may process IP addresses and access logs for security and operations. We use the server’s default log settings. We have not set a fixed deletion schedule, so logs may remain until they are rotated or removed.',
              'আপনার থিমের পছন্দ ব্রাউজারে থাকে। আমাদের অ্যাপ ও ডেটাবেস ইউরোপীয় ইউনিয়নে অবস্থিত Contabo-এর একই সার্ভারে চলে। আমরা অ্যানালিটিকস বা বাইরের কোনো ত্রুটি পর্যবেক্ষণ সেবা ব্যবহার করি না। নিরাপত্তা ও সেবা পরিচালনার জন্য হোস্টিং সেবা আইপি ঠিকানা ও অ্যাক্সেস লগ প্রক্রিয়া করতে পারে। আমরা সার্ভারের ডিফল্ট লগ সেটিংস ব্যবহার করি। লগ মুছে ফেলার নির্দিষ্ট সময়সীমা ঠিক করিনি। ফলে পুরোনো লগ প্রতিস্থাপন বা মুছে না ফেলা পর্যন্ত থেকে যেতে পারে।',
            ),
          ],
          [
            l('When you open a workspace', 'ওয়ার্কস্পেস ব্যবহার করলে'),
            l(
              'We use your profile, account details, sessions and workspace membership to sign you in and control access. We use the financial records you enter to maintain your ledger and generate reports. Resend processes your email address and message content to deliver sign-in links and account emails. Resend stores message content and delivery logs in the United States. Its standard retention period for these records is 30 days.',
              'সাইন ইন ও প্রবেশাধিকার নিয়ন্ত্রণের জন্য আমরা আপনার প্রোফাইল, অ্যাকাউন্টের তথ্য, সেশন ও ওয়ার্কস্পেসের সদস্যপদের তথ্য ব্যবহার করি। আপনার দেওয়া আর্থিক তথ্য দিয়ে হিসাব রাখি ও প্রতিবেদন তৈরি করি। সাইন ইন লিংক ও অ্যাকাউন্টের ইমেইল পাঠাতে Resend আপনার ইমেইল ঠিকানা ও বার্তার বিষয়বস্তু প্রক্রিয়া করে। Resend যুক্তরাষ্ট্রে বার্তার বিষয়বস্তু ও ইমেইল পাঠানোর লগ সংরক্ষণ করে। এসব তথ্য সংরক্ষণের সাধারণ মেয়াদ ৩০ দিন।',
            ),
          ],
          [
            l('AI Connect and ChatGPT', 'AI Connect ও ChatGPT'),
            l(
              'When you connect ChatGPT or another assistant, it can request financial information from the workspace you authorize, such as balances, transactions, budgets, goals and bills. With write access it can record new transactions. You can revoke access in AI Connect. Revocation stops future access but does not erase information already shared with the assistant’s provider.',
              'ChatGPT বা অন্য সহকারী সংযুক্ত করলে আপনার অনুমোদিত ওয়ার্কস্পেস থেকে অনুমতি অনুযায়ী ব্যালেন্স, লেনদেন, বাজেট, লক্ষ্য ও বিলের তথ্য চাইতে পারে। লেখার অনুমতি থাকলে নতুন লেনদেন যোগ করতে পারে। AI Connect থেকে অনুমতি প্রত্যাহার করলে ভবিষ্যৎ প্রবেশাধিকার বন্ধ হয়। সহকারীর সেবাদাতাকে আগে দেওয়া তথ্য এতে মুছে যায় না।',
            ),
          ],
          [
            l('Access, export and deletion', 'তথ্য দেখা, রপ্তানি ও মুছে ফেলা'),
            l(
              'In settings you can export records, end sessions and delete your account. We keep your personal workspace records until you delete your account. After recent sign-in and email confirmation, deletion removes the account and its solely owned workspaces from the active database. An anonymous deletion event remains. We do not currently maintain database backups. Keep your own exports. Contact support about your data.',
              'সেটিংস থেকে আপনি তথ্য রপ্তানি, সেশন বন্ধ ও অ্যাকাউন্ট মুছে ফেলতে পারেন। অ্যাকাউন্ট মুছে ফেলা পর্যন্ত আমরা আপনার ব্যক্তিগত ওয়ার্কস্পেসের তথ্য রাখি। সম্প্রতি সাইন ইন করে ইমেইলে নিশ্চিত করার পর সক্রিয় ডেটাবেস থেকে অ্যাকাউন্ট ও শুধু আপনার মালিকানাধীন ওয়ার্কস্পেস মুছে যায়। পরিচয়বিহীন একটি মুছে ফেলার রেকর্ড থেকে যায়। বর্তমানে আমরা ডেটাবেসের ব্যাকআপ রাখি না। নিজের তথ্য রপ্তানি করে রাখুন। তথ্যসংক্রান্ত প্রশ্নে সহায়তা দলের সঙ্গে যোগাযোগ করুন।',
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
              'Use AjkerHisab for personal records that you have the right to manage. Keep your sign-in methods secure and review your entries. Do not access another person’s workspace or submit unlawful content.',
              'নিজের যেসব ব্যক্তিগত হিসাব পরিচালনার অধিকার আপনার আছে, সেগুলোর জন্য আজকের হিসাব ব্যবহার করুন। সাইন ইনের মাধ্যম সুরক্ষিত রাখুন ও নিজের দেওয়া তথ্য যাচাই করুন। অন্যের ওয়ার্কস্পেসে প্রবেশ বা বেআইনি বিষয়বস্তু জমা দেবেন না।',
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
            l('Connected assistants', 'সংযুক্ত সহকারী'),
            l(
              'Review the workspace and permissions before connecting an assistant. Check amounts and accounts before confirming a new entry. Recording a transaction changes your books only. It does not move money.',
              'সহকারী সংযুক্ত করার আগে ওয়ার্কস্পেস ও অনুমতি যাচাই করুন। নতুন লেনদেন নিশ্চিত করার আগে পরিমাণ ও অ্যাকাউন্ট মিলিয়ে নিন। লেনদেন যোগ করলে শুধু হিসাব বদলায়, টাকা স্থানান্তর হয় না।',
            ),
          ],
          [
            l('Your records and service changes', 'আপনার তথ্য ও সেবার পরিবর্তন'),
            l(
              'You retain rights to your records and allow us to process them to provide the service. You can export your data and close your account in settings. Features may change. Keep independent copies of important records. Contact support about disputes. These terms do not limit rights that applicable law protects.',
              'আপনার তথ্যের ওপর আপনার অধিকার বজায় থাকে। সেবা দেওয়ার জন্য আপনি আমাদের সেই তথ্য প্রক্রিয়া করার অনুমতি দেন। সেটিংস থেকে তথ্য রপ্তানি ও অ্যাকাউন্ট বন্ধ করতে পারেন। ফিচার পরিবর্তিত হতে পারে। গুরুত্বপূর্ণ তথ্যের আলাদা কপি রাখুন। বিরোধের বিষয়ে সহায়তা দলের সঙ্গে যোগাযোগ করুন। প্রযোজ্য আইন যে অধিকার সুরক্ষিত রাখে, এই শর্তগুলো তা সীমিত করে না।',
            ),
          ],
        ],
  };
}
