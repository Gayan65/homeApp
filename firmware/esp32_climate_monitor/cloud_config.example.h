// The Supabase project that readings are sent to.
//
// Copy this file to cloud_config.h in the same folder and fill in the two
// values. cloud_config.h is not committed to git, so your project's address
// and key stay on your computer. While they are empty the sketch works as
// before and only does not upload.
//
// Both values are in the Supabase dashboard of your project:
//   SUPABASE_URL  the project URL, like "https://abcdefghijklmnop.supabase.co"
//   SUPABASE_KEY  the publishable key (Settings > API Keys), which starts
//                 with "sb_publishable_". Never put a secret key here.
//
// The table has to exist first: see backend/supabase/schema.sql.

#define SUPABASE_URL ""
#define SUPABASE_KEY ""
