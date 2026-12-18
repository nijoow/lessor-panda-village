import { type RefObject } from "react";
import { VillageGlyph } from "./VillageGlyph";

interface VillageGuideProps {
  onClose: () => void;
  onBack?: () => void;
  panelRef?: RefObject<HTMLElement | null>;
}

export const VillageGuide = ({ onClose, onBack, panelRef }: VillageGuideProps) => {
  return (
    <section
      ref={panelRef}
      id="village-guide"
      aria-labelledby="guide-title"
      tabIndex={-1}
      className="hud-surface settings-panel guide-panel"
    >
      <header className="guide-heading">
        <div className="guide-title-group">
          {onBack && (
            <button
              type="button"
              className="guide-back"
              aria-label="마을 설정으로 돌아가기"
              onClick={onBack}
            >
              <VillageGlyph name="back" />
            </button>
          )}
          <h2 id="guide-title">조작법</h2>
        </div>
        <button type="button" className="guide-close" aria-label="조작법 닫기" onClick={onClose}>
          <VillageGlyph name="close" />
        </button>
      </header>
      <dl className="guide-controls">
        <div><dt>이동</dt><dd>
          <span className="mouse-guide"><kbd>WASD</kbd> / 방향키 · 바닥 우클릭</span>
          <span className="touch-guide">가고 싶은 바닥을 탭</span>
        </dd></div>
        <div><dt>카메라</dt><dd>
          <span className="mouse-guide">드래그로 회전 · 휠로 확대·축소</span>
          <span className="touch-guide">드래그로 회전 · 두 손가락으로 확대·축소</span>
        </dd></div>
        <div className="mouse-guide"><dt>달리기 · 점프</dt><dd><kbd>Shift</kbd> + 이동 · <kbd>Space</kbd></dd></div>
        <div><dt>상호작용</dt><dd>
          <span className="mouse-guide">가까이에서 <kbd>E</kbd></span>
          <span className="touch-guide">가까이에서 뜨는 행동 버튼을 탭</span>
        </dd></div>
        <div><dt>인사 · 춤</dt><dd>
          <span className="mouse-guide"><kbd>1</kbd> 인사 · <kbd>2</kbd> 춤</span>
          <span className="touch-guide">오른쪽 아래 인사 · 춤 버튼</span>
        </dd></div>
        <div><dt>채팅</dt><dd>
          <span className="mouse-guide"><kbd>Enter</kbd>로 열기 · 보내기</span>
          <span className="touch-guide">왼쪽 아래 대화하기</span>
        </dd></div>
      </dl>
      <h3>마을에서 할 일</h3>
      <ul className="guide-activities">
        <li><VillageGlyph name="boat" />나루에서 꽃잎 배를 건너편 바구니로 띄우기</li>
        <li><VillageGlyph name="wave" />레파·레미 곁에서 손 흔들기</li>
        <li><VillageGlyph name="map" />지도에서 길 안내를 열고 목적지까지 걷기</li>
        <li><VillageGlyph name="map" />강가 벤치에서 사진 찍기 · 게시판에 쪽지 남기기</li>
        <li><VillageGlyph name="bag" />대나무 모으기 · 산책 기념품 찾기</li>
      </ul>
    </section>
  );
}
