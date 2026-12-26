import { useDeck } from "../lib/deckContext";
import { LibrarySwitch } from "./LibrarySwitch";

interface LibraryBarProps {
  showClusters?: boolean;
  showNoise?: boolean;
  showMinCluster?: boolean;
}

export function LibraryBar({
  showClusters = false,
  showNoise = false,
  showMinCluster = false,
}: LibraryBarProps) {
  const { libraryMode, libraryData } = useDeck();
  const section = libraryData[libraryMode];

  return (
    <div className="library-bar">
      <LibrarySwitch />
      <span className="library-bar-chip">示意语料</span>
      <span className="library-bar-stat">
        <span className="mono">{section.totalInputs}</span> 条输入
      </span>
      {showMinCluster ? (
        <span className="library-bar-stat">
          <span className="mono">{section.minClusterSize}</span> 最小簇点数
        </span>
      ) : null}
      {showClusters ? (
        <span className="library-bar-stat">
          <span className="mono">{section.clusterCount}</span> 个簇
        </span>
      ) : null}
      {showNoise ? (
        <span className="library-bar-stat">
          <span className="mono">{section.noiseCount}</span> 个噪声
        </span>
      ) : null}
    </div>
  );
}
