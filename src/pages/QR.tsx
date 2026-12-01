import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { useCurrent } from '../lib/store';
import { PageTitle, Section, Segmented } from '../components/ui';

export default function QR() {
  const { t } = useCurrent();
  const [target, setTarget] = useState<'live' | 'standings' | 'bracket' | ''>('live');
  const [img, setImg] = useState('');
  const url = `${location.origin}${location.pathname}#/${target}`;

  useEffect(() => {
    QRCode.toDataURL(url, { width: 560, margin: 1, color: { dark: '#0b2a1f', light: '#ffffff' }, errorCorrectionLevel: 'H' }).then(setImg);
  }, [url]);

  return (
    <>
      <PageTitle kicker="접속 QR" title="회원 접속 QR">
        코트 입구에 띄우거나 단톡방에 공유하면 회원이 바로 접속합니다.
      </PageTitle>
      <Section title="연결 화면">
        <Segmented
          value={target}
          onChange={setTarget}
          options={[
            { value: 'live', label: '실시간 경기' },
            { value: 'standings', label: '순위표' },
            { value: 'bracket', label: '대진표' },
            { value: '', label: '홈' },
          ]}
        />
        <div className="qr-wrap">
          <div className="qr-card">
            <span className="qr-title">천보회 TENNIS LIVE</span>
            {img && <img src={img} alt="접속 QR 코드" />}
            <span className="qr-ball" />
            <b>{t?.name ?? '월례회'}</b>
            <small>{url}</small>
          </div>
        </div>
        <div className="inline center">
          <a className="btn primary" href={img} download="cheonbo-tennis-qr.png">
            QR 이미지 저장
          </a>
          <button
            className="btn ghost"
            onClick={() => {
              if (navigator.share) navigator.share({ title: '천보회 TENNIS LIVE', url }).catch(() => {});
              else navigator.clipboard?.writeText(url).then(() => alert('링크를 복사했습니다.'));
            }}
          >
            링크 공유
          </button>
        </div>
      </Section>
    </>
  );
}
