import { useState, useEffect, useRef } from 'react';
import FontDropdown from './accessibility-helpers/FontDropdown';
import SwitchSlider from './accessibility-helpers/SwitchSlider';
import TextSizeSlider from './accessibility-helpers/TextSizeSlider';
import Narrator from './accessibility-helpers/Narrator';
import Magnifier from './accessibility-helpers/Magnifier';


// function that displays accessibility settings and handles switches
function Accessibility() {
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

  //handles dark mode switch setting isDark to true or false based on switch state
  //local storage stores the state of darkmode button for if screen is refreshed
  const [isDark, setIsDark] = useState(() => {
    const saved = localStorage.getItem('theme');
    if (saved) return saved === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  //if dark mode slider is on then sets the theme in the CSS to dark mode
  //local storage then saves the state of theme for screen refreshing
  useEffect(() => {
    const theme = isDark ? 'dark' : 'light';
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('theme', theme);
  }, [isDark]);

  const [isMagnifier, setIsMagnifier] = useState(() => localStorage.getItem('magnifier') === 'true');
  useEffect(() => {
    localStorage.setItem('magnifier', String(isMagnifier));
  }, [isMagnifier]);

  const [isNarrator, setIsNarrator] = useState(() => {
    return localStorage.getItem('narrator') === 'true';
  });

  useEffect(() => {
    localStorage.setItem('narrator', String(isNarrator));
  }, [isNarrator]);

  //displays accessibility options
  return (
    <>
      <Narrator isActive={isNarrator} />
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
        <TextSizeSlider />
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
          label="Narrator"
          checked={isNarrator}
          onChange={setIsNarrator}
        />
      </section>
    </>
  );
}


export default Accessibility;
