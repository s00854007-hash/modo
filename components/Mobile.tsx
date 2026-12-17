import { useState } from "react";
import { getCountries, getCountryCallingCode } from "libphonenumber-js";
import { contact } from "../contact.mjs";

const regions = new Intl.DisplayNames(["en"], { type: "region" });
const countries = getCountries()
  .map((code) => ({
    code,
    name: regions.of(code) || code,
    dial: getCountryCallingCode(code),
  }))
  .sort((a, b) => a.name.localeCompare(b.name, "en"));

export function DeliveryCountry({ value = "" }: { value?: string }) {
  const saved = value.trim().toLowerCase();
  const selected = countries.find(
    (c) => c.name.toLowerCase() === saved || c.code.toLowerCase() === saved,
  );
  return (
    <label>
      Country
      <select
        name="country"
        autoComplete="country-name"
        required
        defaultValue={selected?.name || ""}
      >
        <option value="">Select a country</option>
        {countries.map(({ code, name }) => (
          <option key={code} value={name}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

export function Mobile({ data = {} }: any) {
  const [country, setCountry] = useState(data.countryCode || "");
  const [phone, setPhone] = useState(data.phone || "");
  const dial = countries.find((x) => x.code === country)?.dial;
  return (
    <>
      <label>
        Country
        <select
          name="countryCode"
          autoComplete="country"
          required
          value={country}
          onChange={(e) => {
            setCountry(e.target.value);
            const input = e.target.form?.elements.namedItem(
              "phone",
            ) as HTMLInputElement;
            input?.setCustomValidity("");
          }}
        >
          <option value="">Select your country</option>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name} (+{c.dial})
            </option>
          ))}
        </select>
      </label>
      <label>
        Mobile number
        <span className="flex items-baseline gap-3">
          {dial && (
            <strong className="shrink-0 whitespace-nowrap">+{dial}</strong>
          )}
          <input
            name="phone"
            type="tel"
            autoComplete="tel-national"
            required
            maxLength={30}
            placeholder="Mobile number"
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              e.target.setCustomValidity("");
            }}
            onBlur={(e) =>
              e.target.setCustomValidity(
                country && phone && !contact({ phone, countryCode: country })
                  ? "Enter a valid mobile number for the selected country."
                  : "",
              )
            }
          />
        </span>
      </label>
    </>
  );
}
