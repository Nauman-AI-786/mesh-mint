// Fill in all four to switch the paid plan on. While url or key is empty, the site stays free.
export default {
  supabaseUrl: "",   // Supabase → Project Settings → API → Project URL
  supabaseKey: "",   // the "anon public" key only. NEVER the service_role key.
  price: "",         // for example "Rs 500 for 30 days"
  payTo: ""          // for example "Easypaisa 03xx-xxxxxxx (account name)"
};
