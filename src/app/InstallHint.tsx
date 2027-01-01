import { answerInstall, install, useInstallOffer } from './install';
import './join.css';

export function InstallHint() {
  const offer = useInstallOffer();
  if (offer === null) return null;
  return (
    <div className="install-hint" data-install-hint={offer}>
      <p>{offer === 'prompt' ? 'Install Retro Island' : 'To install, tap Share, then Add to Home Screen'}</p>
      {offer === 'prompt' && (
        <button type="button" className="secondary" data-install onClick={install}>
          Install
        </button>
      )}
      <button type="button" className="secondary" data-install-dismiss aria-label="Dismiss the install hint" onClick={answerInstall}>
        ✕
      </button>
    </div>
  );
}
