/**
 * The address, or an error that doesn't repeat it: it can hold a password. An unescaped / or
 * # in the password would otherwise end up in the host or the path, which errors quote.
 * @param {string} setting
 * @param {string | undefined} address
 * @returns {string}
 */
export function checkedAddress(setting, address) {
  if (address && /^postgres(ql)?:\/\//.test(address) && URL.canParse(address)) {
    const { pathname, hash } = new URL(address);
    if (/^\/[\w-]+$/.test(pathname) && !hash) return address;
  }
  throw new Error(
    `${setting} isn't a Postgres address, such as postgresql:///dividends (in a password, write / as %2F, # as %23, % as %25).`,
  );
}
