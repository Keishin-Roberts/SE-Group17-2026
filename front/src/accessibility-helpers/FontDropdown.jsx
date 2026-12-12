import { useState, useEffect } from 'react';

/**
 * dropdown box of font families the user can change to
 * options holds the font choices for the user that are displayed
 * useEffect element changes the font in the CSS to the chosen font
 */
export default function FontDropdown() {
  const options = [
    { label: 'Arial (Default)', value: 'Arial, sans-serif' },
    { label: 'Roboto Mono (Monospace)', value: '"Roboto Mono", monospace' },
    { label: 'Comic Sans (Dyslexia Friendly)', value: '"Comic Sans MS", "Comic Sans", cursive' },
    { label: 'Verdana (Wide Spacing)', value: 'Verdana, Geneva, sans-serif' },
  ];

  const [selectedFont, setSelectedFont] = useState(() => {
    return localStorage.getItem('selectedFont') || options[0].value;
  });


  useEffect(() => {
    document.documentElement.style.setProperty('--chosen-font', `${selectedFont}`);
    localStorage.setItem('selectedFont', selectedFont);
  }, [selectedFont]);

  return (
    <div className="font-settings">
      <label className="dropdown-title" htmlFor="font-dropdown">Font Style: </label>
      <div>
        <select
            id="font-dropdown"
            className="font-dropdown"
            value={selectedFont}
            onChange={(e) => setSelectedFont(e.target.value)}
        >
            {options.map((option) => (
            <option key={option.value} value={option.value}>
                {option.label}
            </option>
            ))}
        </select>
      </div>
    </div>
  );
}
