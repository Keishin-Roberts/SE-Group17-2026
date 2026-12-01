import { useState, useEffect } from 'react';

/**
 * slider for the font size
 * useEffect changes the root font size within CSS
 * all CSS uses rem sizing for font so the whole app fonts are changed
 * max value set to 200% size with min value being 14px for 1rem
 * local storage is used to store information on users device so when screen is refreshed
 * settings arent reset
 */
export default function TextSizeSlider() {
  const [value, setValue] = useState(() => {
    const saved = localStorage.getItem('fontSize');
    return saved ? Number(saved) : 16;
  });

  useEffect(() => {
    document.documentElement.style.setProperty('--font-size', `${value}px`);
    localStorage.setItem('fontSize', String(value));
  }, [value]);

  return (
    <div className="font-size-slider">
      <label className="slider-title" htmlFor="text-size">
        Text Size:
      </label>

      <div className="slider-row">
        <input
          id="text-size"
          type="range"
          min={14}
          max={32}
          step={1}
          value={value}
          onChange={(e) => setValue(Number(e.target.value))}
        />
        <strong>{value}px</strong>
      </div>
    </div>
  );
}
