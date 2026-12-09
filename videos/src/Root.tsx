import { Composition } from "remotion";
import { Bienvenue } from "./Bienvenue";
import { bienvenueDefaults, bienvenueSchema, totalFrames, FPS } from "./props";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="Bienvenue"
        component={Bienvenue}
        schema={bienvenueSchema}
        defaultProps={bienvenueDefaults}
        width={1920}
        height={1080}
        fps={FPS}
        durationInFrames={750}
        calculateMetadata={({ props }) => ({ durationInFrames: totalFrames(props) })}
      />
      <Composition
        id="Bienvenue-carre"
        component={Bienvenue}
        schema={bienvenueSchema}
        defaultProps={bienvenueDefaults}
        width={1080}
        height={1080}
        fps={FPS}
        durationInFrames={750}
        calculateMetadata={({ props }) => ({ durationInFrames: totalFrames(props) })}
      />
    </>
  );
};
