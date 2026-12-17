import {
  parsePhoneNumberFromString,
  isSupportedCountry,
} from "libphonenumber-js";

export function contactError(details) {
  if (!details || typeof details.name !== "string" || !details.name.trim())
    return "Enter your full name";
  if (
    typeof details.email !== "string" ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email)
  )
    return "A valid account email is required";
  if (!details.countryCode) return "Select your mobile country code";
  if (!contact(details))
    return "Enter a valid mobile number for the selected country";
  return "";
}

export function addressError(address) {
  if (
    !address ||
    !["house", "street", "city", "state", "country"].every(
      (k) => typeof address[k] === "string" && address[k].trim(),
    )
  )
    return "Complete your delivery address";
  if (
    typeof address.pin !== "string" ||
    !/^[A-Za-z0-9][A-Za-z0-9 -]{1,11}$/.test(address.pin.trim())
  )
    return "Enter a valid postal code";
  return "";
}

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
