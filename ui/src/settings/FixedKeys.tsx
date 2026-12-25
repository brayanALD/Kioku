interface Props {
  /** Lo que hace cada una y, después, sus teclas. */
  keys: readonly (readonly string[])[];
}

/** Teclas que no se pueden cambiar. */
export function FixedKeys({ keys }: Props) {
  return (
    <ul className="shortcuts">
      {keys.map(([does, ...names]) => (
        <li key={does}>
          <span>{does}</span>
          <span className="keys">
            {names.map((name) => (
              <kbd key={name}>{name}</kbd>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}
