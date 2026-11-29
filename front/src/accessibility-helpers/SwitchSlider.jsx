/** 
 * Toggle Switch
 * Uses label to distinguish each instance of SwitchSlider
 * Checked stores a boolean value of whether the switch is on or off
 * onChange is to set the function of the button when toggled
 */

export default function SwitchSlider({ label = 'Enable notifications', checked, onChange }) {
  return (
    <label className="switch-wrapper">
      {label && <span className="switch-label">{label}</span>}
      <input
        type="checkbox"
        className="switch-input"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="switch-track">
        <span className="switch-thumb" />
      </span>
    </label>
  );
}