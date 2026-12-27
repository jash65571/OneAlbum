for (const field of ["ALBUMDAYS_GOOGLE_VERIFY", "ALBUMDAYS_BING_VERIFY"])
  if (process.env[field] && !/^[a-zA-Z0-9_-]{8,150}$/.test(process.env[field]))
    throw Error("Provide only a public verification code");
const signup = process.env.NEXT_PUBLIC_LETTERS_URL;
if (
  signup &&
  (!/^https:\/\/[a-z0-9.-]+\/[a-zA-Z0-9/_-]+$/.test(signup) ||
    process.env.ALBUMDAYS_CONFIRM_FORM !== signup ||
    !process.env.NEXT_PUBLIC_CLOUD_ORIGIN)
)
  throw Error(
    "Opt-in form requires a reviewed HTTPS address and matching release approval",
  );
export default {
  output: "export",
  basePath: "/OneAlbum",
  trailingSlash: true,
  devIndicators: false,
  images: { unoptimized: true },
  experimental: { cpus: 3 },
};
