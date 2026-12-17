import {
  parsePhoneNumberFromString,
  isSupportedCountry,
} from "libphonenumber-js";

export function checkoutDetails(user, saved = {}, draft = {}) {
  const { phone, countryCode, country } = user.data || {};
  return {
    name: user.name,
    phone,
    countryCode,
    house: saved.house,
    street: saved.street,
    city: saved.city,
    state: saved.state,
    pin: saved.pin,
    country: saved.country || country,
    ...draft,
    email: user.email,
  };
}

export function contact({ phone, countryCode }) {
  if (
    typeof countryCode !== "string" ||
    !isSupportedCountry(countryCode) ||
    typeof phone !== "string" ||
    !/^\+?[0-9() .-]{4,30}$/.test(phone)
  )
    return null;
  const parsed = parsePhoneNumberFromString(phone, {
    defaultCountry: countryCode,
    extract: false,
  });
  if (!parsed?.isValid() || parsed.country !== countryCode) return null;
  return {
    countryCode,
    country: new Intl.DisplayNames(["en"], { type: "region" }).of(countryCode),
    phone: parsed.nationalNumber,
    internationalPhone: parsed.number,
  };
}
