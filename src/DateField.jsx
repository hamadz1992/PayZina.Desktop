import React from "react";

// Preserve native calendar, keyboard editing and ISO values.
export const displayDate = value => value ? value.split("-").reverse().join("-") : "يوم-شهر-سنة";

export default function DateField({value, ...props}) {
  const display = displayDate(value);
  return <span className="localDateField">
    <input {...props} type="date" value={value} dir="ltr"/>
    <bdi aria-hidden="true" dir={value ? "ltr" : "rtl"}>{display}</bdi>
  </span>;
}
