import { useEffect, useState } from "react";
import { usePaywallSettings } from "../../context/PaywallSettingsContext";
import "../../styles/core/DonateWidget.scss";

function DonateIcon(props) {
  return (
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" {...props}>
	  <path d="M12 21s-7-4.35-7-10a4 4 0 0 1 7-2.65A4 4 0 0 1 19 11c0 5.65-7 10-7 10Z" />
	  <path d="M12 11v5m-2-2h4" />
	</svg>
  );
}

export default function DonateWidget() {
  const { donationQrUrl, donationButtonEnabled } = usePaywallSettings();
  const [isOpen, setIsOpen] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState("");

  async function handleDownloadQr() {
    setIsDownloading(true);
    setDownloadError("");

    try {
      const response = await fetch(donationQrUrl);
      if (!response.ok) throw new Error(`QR download failed with status ${response.status}`);

      const image = await response.blob();
      const extension = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
      }[image.type] ?? "png";
      const downloadUrl = URL.createObjectURL(image);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = `smart-score-donation-qr.${extension}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    } catch (error) {
      console.error("Could not download donation QR code", error);
      setDownloadError("Could not download the QR code. Please try again.");
    } finally {
      setIsDownloading(false);
    }
  }

  useEffect(() => {
	if (!isOpen) return undefined;
	function handleKeyDown(event) {
	  if (event.key === "Escape") setIsOpen(false);
	}
	window.addEventListener("keydown", handleKeyDown);
	return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  if (!donationButtonEnabled) return null;

  return (
	<>
	  <button
		type="button"
		className="donate-widget__trigger"
		onClick={() => setIsOpen(true)}
		aria-label="Donate to Smart Score"
		aria-haspopup="dialog"
		aria-expanded={isOpen}
	  >
		<DonateIcon aria-hidden="true" />
		<span>Donate</span>
	  </button>
	  {isOpen && (
		<div className="donate-widget__backdrop" onMouseDown={(event) => {
		  if (event.target === event.currentTarget) setIsOpen(false);
		}}>
		  <section className="donate-widget__dialog" role="dialog" aria-modal="true" aria-labelledby="donate-widget-title" aria-describedby="donate-widget-description">
			<button type="button" className="donate-widget__close" onClick={() => setIsOpen(false)} aria-label="Close donation dialog">×</button>
			<div className="donate-widget__header">
			  <div className="donate-widget__icon"><DonateIcon aria-hidden="true" /></div>
			  <span className="donate-widget__eyebrow">Support independent learning</span>
			  <h2 id="donate-widget-title">Help us make learning better</h2>
			  <p id="donate-widget-description">Smart Score is built to help students prepare with confidence. If our work has helped you, you can support what we do with an optional contribution.</p>
			</div>
			{donationQrUrl ? (
			  <>
				<div className="donate-widget__scan-card">
				  <div className="donate-widget__scan-heading">
					<span className="donate-widget__step">1</span>
					<div><strong>Open your preferred UPI app</strong><small>Tap “Scan QR” or the QR scanner option</small></div>
				  </div>
				  <div className="donate-widget__qr-frame">
					<img src={donationQrUrl} alt="Donation QR code to scan with a UPI app" />
				  </div>
				  <button type="button" className="donate-widget__download" onClick={handleDownloadQr} disabled={isDownloading}>
					<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
					  <path d="M12 3v12m0 0 4-4m-4 4-4-4M5 17v3h14v-3" />
					</svg>
					{isDownloading ? "Preparing download…" : "Download QR code"}
				  </button>
				  {downloadError && <p className="donate-widget__download-error" role="status">{downloadError}</p>}
				  <div className="donate-widget__scan-heading donate-widget__scan-heading--last">
					<span className="donate-widget__step">2</span>
					<div><strong>Scan the code and enter an amount</strong><small>Give only if you wish—any amount is appreciated</small></div>
				  </div>
				</div>
				<p className="donate-widget__thank-you"><strong>Thank you for being here.</strong> Your encouragement means a lot to our team and helps us keep improving Smart Score for learners.</p>
			  </>
			) : (
			  <>
				<p className="donate-widget__unavailable" role="status">The donation QR code is not available just yet. Please check back later.</p>
				<p className="donate-widget__thank-you"><strong>Thank you for your kindness.</strong> We appreciate your interest in supporting better learning tools for students.</p>
			  </>
			)}
		  </section>
		</div>
	  )}
	</>
  );
}
