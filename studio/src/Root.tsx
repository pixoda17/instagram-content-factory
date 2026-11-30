import { Composition } from "remotion";
import { Hello } from "./compositions/Hello";
import { Library, LIBRARY, LIB_SECONDS } from "./compositions/Library";
import { DemoReel, DemoProps } from "./compositions/DemoReel";
import { ShortlistReel, ShortlistProps } from "./compositions/ShortlistReel";

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="Hello" component={Hello} durationInFrames={60} fps={30} width={1080} height={1920} />
    <Composition id="Library" component={Library} durationInFrames={LIBRARY.length * LIB_SECONDS * 30} fps={30} width={1080} height={1920} />
    <Composition id="DemoReel" component={DemoReel as any} fps={30} width={1080} height={1920} durationInFrames={30}
      defaultProps={{ words: [], scenes: [{ n: 1, start: 0, end: 1 }], keys: {}, duration: 1 } as DemoProps}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.round((props as DemoProps).duration * 30) })} />
    <Composition id="ShortlistReel" component={ShortlistReel as any} fps={30} width={1080} height={1920} durationInFrames={30}
      defaultProps={{ words: [], scenes: [{ n: 1, start: 0, end: 1 }], keys: {}, duration: 1 } as ShortlistProps}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.round((props as ShortlistProps).duration * 30) })} />
  </>
);
