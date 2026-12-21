import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import FontDropdown from './accessibility-helpers/FontDropdown';
import SwitchSlider from './accessibility-helpers/SwitchSlider';
import Magnifier from './accessibility-helpers/Magnifier';


/**
 * Persist display preferences and let the user disable the timer.
 * @param {{inactivityEnabled: boolean, onInactivityChange: (value: boolean) => void}} props Timer controls.
 */
function Accessibility({ inactivityEnabled, onInactivityChange }) {
  const [isOpen, setIsOpen] = useState(false);
  const toggleRef = useRef(null);

  // Escape closes the panel and returns keyboard focus to its button.
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        toggleRef.current?.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const [isDark, setIsDark] = useState(() => {
    const savedTheme = localStorage.getItem('theme');
    if (savedTheme === 'dark' || savedTheme === 'light') {
      return savedTheme === 'dark';
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  // Apply the theme before the browser paints the React UI.
  useLayoutEffect(() => {
    const theme = isDark ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('theme', theme);
  }, [isDark]);

  const [isMagnifier, setIsMagnifier] = useState(() => localStorage.getItem('magnifier') === 'true');
  useEffect(() => {
    localStorage.setItem('magnifier', String(isMagnifier));
  }, [isMagnifier]);

  //displays accessibility options
  return (
    <>
      {isMagnifier && <Magnifier />}
      <button
        ref={toggleRef}
        type="button"
        className="accessibility-toggle"
        aria-label={isOpen ? 'Close accessibility settings' : 'Open accessibility settings'}
        aria-expanded={isOpen}
        aria-controls="accessibility-panel"
        onClick={() => setIsOpen(previous => !previous)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          {isOpen ? (
            <path d="m6 6 12 12M6 18 18 6" />
          ) : (
            <>
              <circle cx="12" cy="4" r="2" />
              <path d="M4 9h16M12 6v8m0 0-5 7m5-7 5 7" />
            </>
          )}
        </svg>
      </button>

      {/* Keep settings mounted so saved preferences apply even while hidden. */}
      <section
        id="accessibility-panel"
        className="accessibility-container"
        aria-labelledby="accessibility-heading"
        hidden={!isOpen}
      >
        <h2 id="accessibility-heading">Accessibility</h2>
        <FontDropdown />
        <SwitchSlider
          label="Dark Mode"
          checked={isDark}
          onChange={setIsDark}
        />
        <SwitchSlider
          label="Magnifier"
          checked={isMagnifier}
          onChange={setIsMagnifier}
        />
        <SwitchSlider
          label="Inactivity timer"
          checked={inactivityEnabled}
          onChange={onInactivityChange}
        />
      </section>
    </>
  );
}


export default Accessibility;
