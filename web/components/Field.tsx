'use client';

import { useState, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react';
import { ChevronDown, Eye, EyeOff } from './Icons';

type InputProps = InputHTMLAttributes<HTMLInputElement> & { icon: ReactNode };

/** Rounded text input with a leading orange icon. Password inputs get a show/hide toggle. */
export function Field({ icon, type = 'text', ...rest }: InputProps) {
  const [show, setShow] = useState(false);
  const isPassword = type === 'password';
  return (
    <label className="field">
      <span className="field-icon">{icon}</span>
      <input {...rest} type={isPassword && show ? 'text' : type} aria-label={rest.placeholder} />
      {isPassword && (
        <button
          type="button"
          className="field-eye"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? 'Hide password' : 'Show password'}
        >
          {show ? <EyeOff /> : <Eye />}
        </button>
      )}
    </label>
  );
}

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  icon: ReactNode;
  placeholder: string;
  options: string[];
};

/** Rounded dropdown matching the text fields. */
export function SelectField({ icon, placeholder, options, value, ...rest }: SelectProps) {
  return (
    <label className={value ? 'field' : 'field empty'}>
      <span className="field-icon">{icon}</span>
      <select {...rest} value={value} aria-label={placeholder}>
        <option value="" disabled>
          {placeholder}
        </option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
      <span className="field-chevron">
        <ChevronDown />
      </span>
    </label>
  );
}
