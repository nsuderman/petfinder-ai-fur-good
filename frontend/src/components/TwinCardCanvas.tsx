import { useEffect, useRef, useState } from 'react';
import { Download, Lock, Sparkles } from 'lucide-react';
import { createDonation, formatAge, formatMoney } from '../api';
import type { Currency, DonationReceipt, LedgerSummary, TwinMatch } from '../types';

interface TwinCardCanvasProps {
  userImageUrl: string;
  twin: TwinMatch;
  currency: Currency;
  onDonated: (receipt: DonationReceipt, ledger: LedgerSummary) => void;
}

export function TwinCardCanvas({
  userImageUrl,
  twin,
  currency,
  onDonated,
}: TwinCardCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [purchasing, setPurchasing] = useState(false);
  const [receiptId, setReceiptId] = useState<string | null>(null);

  useEffect(() => {
    setUnlocked(false);
    setReceiptId(null);
  }, [userImageUrl, twin.PetID]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const loadImg = (src: string) =>
      new Promise<HTMLImageElement>((resolve, reject) => {
        const im = new Image();
        im.crossOrigin = 'anonymous';
        im.onload = () => resolve(im);
        im.onerror = reject;
        im.src = src;
      });

    Promise.all([loadImg(userImageUrl), loadImg(`/api/pet-image/${twin.PetID}`)])
      .then(([uImg, tImg]) => {
        const W = 900;
        const H = 520;
        canvas.width = W;
        canvas.height = H;

        ctx.fillStyle = '#09090B';
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = '#27272A';
        ctx.lineWidth = 3;
        ctx.strokeRect(14, 14, W - 28, H - 28);

        ctx.fillStyle = '#10B981';
        ctx.font = '600 13px "Inter", sans-serif';
        ctx.fillText('UNTILHOME · RESCUE TWIN KEEPSAKE', 42, 54);

        ctx.fillStyle = '#FAFAFA';
        ctx.font = '600 26px "Plus Jakarta Sans", sans-serif';
        ctx.fillText(`Meet ${twin.Name} — ${twin.match_pct}% Visual Match`, 42, 92);

        const drawCover = (img: HTMLImageElement, x: number, y: number, w: number, h: number) => {
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(x, y, w, h, 16);
          ctx.clip();
          const scale = Math.max(w / img.width, h / img.height);
          const dw = img.width * scale;
          const dh = img.height * scale;
          ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
          ctx.restore();
          ctx.strokeStyle = '#27272A';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(x, y, w, h, 16);
          ctx.stroke();
        };

        drawCover(uImg, 42, 120, 380, 290);
        drawCover(tImg, 478, 120, 380, 290);

        ctx.fillStyle = '#F95738';
        ctx.beginPath();
        ctx.arc(450, 265, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 16px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${Math.round(twin.match_pct)}%`, 450, 271);
        ctx.textAlign = 'left';

        ctx.fillStyle = '#A1A1AA';
        ctx.font = '600 13px "Inter", sans-serif';
        ctx.fillText('YOUR PET', 42, 438);
        ctx.fillText(
          `RESCUE TWIN · ${twin.Name.toUpperCase()} (${twin.BreedName}, ${formatAge(twin.Age)})`,
          478,
          438,
        );

        ctx.fillStyle = '#FAFAFA';
        ctx.font = '500 13px "Inter", sans-serif';
        ctx.fillText(
          `Est. shelter wait: ${Math.round(twin.days_low)}–${Math.round(twin.days_high)} days · Location: ${twin.StateName}, Malaysia`,
          42,
          474,
        );

        if (!unlocked) {
          ctx.save();
          ctx.translate(W / 2, H / 2);
          ctx.rotate(-0.22);
          ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
          ctx.font = '700 38px "Inter", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('PREVIEW · SPONSOR RM 12 TO UNLOCK', 0, 12);
          ctx.restore();
        }
      })
      .catch(() => {});
  }, [userImageUrl, twin, unlocked]);

  const handleUnlock = async () => {
    setPurchasing(true);
    try {
      const res = await createDonation({
        pet_id: twin.PetID,
        pet_name: twin.Name,
        flow_type: 'rescue_twin_card',
        items: [`Rescue Twin Keepsake Card + Micro-Support for ${twin.Name}`],
        amount_myr: 12.0,
        donor_name: 'Twin Supporter',
        payment_method: 'duitnow_sandbox',
      });
      setUnlocked(true);
      setReceiptId(res.receipt.receipt_id);
      onDonated(res.receipt, res.ledger);
    } finally {
      setPurchasing(false);
    }
  };

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `rescue-twin-${twin.PetID}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <div className="studio-card p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="font-display text-lg font-semibold">
            Shareable Rescue Twin Keepsake Card
          </h4>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Unlock high-res watermark-free PNG for a {formatMoney(12, currency)} micro-donation to{' '}
            {twin.Name}.
          </p>
        </div>
        {!unlocked ? (
          <button
            type="button"
            disabled={purchasing}
            onClick={handleUnlock}
            className="inline-flex items-center gap-2 rounded-xl bg-[#F95738] px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-60"
          >
            {purchasing ? (
              'Processing Sandbox Pledge...'
            ) : (
              <>
                <Lock className="h-3.5 w-3.5" /> Unlock Clean PNG ({formatMoney(12, currency)} Sandbox)
              </>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-2 rounded-xl bg-[#10B981] px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90"
          >
            <Download className="h-3.5 w-3.5" /> Download Keepsake PNG
          </button>
        )}
      </div>

      {receiptId && (
        <div className="mb-3 inline-flex items-center gap-1.5 rounded-lg bg-[#10B981]/12 px-3 py-1 text-xs font-medium text-[#10B981]">
          <Sparkles className="h-3.5 w-3.5" /> Unlocked! Simulated Receipt #{receiptId} recorded to{' '}
          {twin.Name}&apos;s fund.
        </div>
      )}

      <canvas
        ref={canvasRef}
        className="w-full rounded-xl border"
        style={{ borderColor: 'var(--border)' }}
      />
    </div>
  );
}
