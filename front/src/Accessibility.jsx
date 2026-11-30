import { useState, useEffect } from 'react';
import FontDropdown from './accessibility-helpers/FontDropdown'; 
import SwitchSlider from './accessibility-helpers/SwitchSlider';
import TextSizeSlider from './accessibility-helpers/TextSizeSlider'
import Magnifier from './accessibility-helpers/Magnifier';
import Narrator from './accessibility-helpers/Narrator';


// function that displays accessibility settings and handles switches
function Accessibility() {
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

  const [isMagnifier, setIsMagnifier] = useState(() => {
    return localStorage.getItem('magnifier') === 'true';
  });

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
    <main className="accessibility-container">
      <Magnifier isActive={isMagnifier} zoom={1.75} size={180} />
      <Narrator isActive={isNarrator} />
      
      <div className="accessibility-content">
        <h1>Accessibility</h1>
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
      </div>
    </main>
  );
}


export default Accessibility;
