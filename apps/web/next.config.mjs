/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: [
    "@chiya/i18n",
    "@chiya/api-client",
    "@chiya/shared-types",
    "@chiya/design-tokens",
    "@chiya/shared-validation",
  ],
};
export default nextConfig;
