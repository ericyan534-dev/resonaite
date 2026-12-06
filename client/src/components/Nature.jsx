import { useEffect, useRef } from 'react';
import { usePrefersReducedMotion } from '../ui/hooks';

/** The low landscape silhouette behind every screen. */
export const BgArt = ({ theme }) => (
  <svg viewBox="0 0 1000 400" preserveAspectRatio="none" style={{
    position:"fixed", bottom:0, left:0, right:0, height:"35vh", zIndex:1, pointerEvents:"none",
    opacity: 0.04, transition:"all 2s ease",
  }}>
    <path d={theme.bgArt} fill={theme.colors.accent}/>
    <path d={theme.bgArt} fill={theme.colors.accentSoft} transform="translate(0,-20)" style={{opacity:0.5}}/>
  </svg>
);

/** Animated landscape for the session greeting, mood check and completion. */
const NatureSceneInner = ({ theme, type = "greeting" }) => {
  const isBreak = type === "break";
  const scenes = {
    forest: (
      <svg viewBox="0 0 400 320" style={{width:"100%",maxWidth:420,display:"block",margin:"0 auto"}}>
        {/* Ground */}
        <ellipse cx="200" cy="310" rx="190" ry="20" fill={theme.colors.bg3} opacity="0.3"/>
        {/* Trees */}
        <g opacity="0.5"><rect x="90" y="180" width="6" height="130" rx="3" fill={theme.colors.accentSoft}>
          <animate attributeName="opacity" values="0.4;0.6;0.4" dur="4s" repeatCount="indefinite"/></rect>
        <polygon points="93,100 60,200 126,200" fill={theme.colors.bg4} opacity="0.7">
          <animateTransform attributeName="transform" type="rotate" values="-0.5,93,200;0.5,93,200;-0.5,93,200" dur="6s" repeatCount="indefinite"/></polygon>
        <polygon points="93,130 68,190 118,190" fill={theme.colors.accent} opacity="0.15"/></g>
        <g opacity="0.6"><rect x="280" y="160" width="7" height="150" rx="3" fill={theme.colors.accentSoft}>
          <animate attributeName="opacity" values="0.5;0.7;0.5" dur="5s" repeatCount="indefinite"/></rect>
        <polygon points="283,80 245,185 321,185" fill={theme.colors.bg4} opacity="0.6">
          <animateTransform attributeName="transform" type="rotate" values="0.3,283,185;-0.3,283,185;0.3,283,185" dur="7s" repeatCount="indefinite"/></polygon>
        <polygon points="283,110 255,175 311,175" fill={theme.colors.accent} opacity="0.12"/></g>
        <g opacity="0.35"><rect x="185" y="140" width="8" height="170" rx="4" fill={theme.colors.accentSoft}/>
        <polygon points="189,50 148,170 230,170" fill={theme.colors.bg4} opacity="0.6">
          <animateTransform attributeName="transform" type="rotate" values="-0.4,189,170;0.4,189,170;-0.4,189,170" dur="8s" repeatCount="indefinite"/></polygon></g>
        {/* Light rays */}
        <line x1="320" y1="0" x2="200" y2="300" stroke={theme.colors.accent} strokeWidth="40" opacity="0.03">
          <animate attributeName="opacity" values="0.02;0.06;0.02" dur="8s" repeatCount="indefinite"/></line>
        <line x1="350" y1="0" x2="260" y2="300" stroke={theme.colors.accent} strokeWidth="25" opacity="0.02">
          <animate attributeName="opacity" values="0.01;0.04;0.01" dur="6s" begin="2s" repeatCount="indefinite"/></line>
        {/* Fireflies */}
        {[{cx:70,cy:160,d:3},{cx:150,cy:120,d:4},{cx:250,cy:100,d:5},{cx:330,cy:170,d:3.5},{cx:180,cy:200,d:4.5}].map((f,i)=>(
          <circle key={i} cx={f.cx} cy={f.cy} r="2" fill={theme.colors.accent}>
            <animate attributeName="opacity" values="0;0.8;0" dur={`${f.d}s`} begin={`${i*0.7}s`} repeatCount="indefinite"/>
            <animateMotion path={`M0,0 Q${10-i*3},${-15+i*2} ${i*4-8},${-25+i*3} Q${-5+i*2},${-10} 0,0`} dur={`${f.d+2}s`} repeatCount="indefinite"/>
          </circle>
        ))}
        {isBreak && <>
          {/* Rain for break mode */}
          {Array.from({length:12}).map((_,i)=>(
            <line key={`r${i}`} x1={30+i*32} y1="-10" x2={25+i*32} y2="10" stroke={theme.colors.accent} strokeWidth="1" opacity="0.15">
              <animateMotion path="M0,0 L-10,330" dur={`${1.2+i*0.1}s`} begin={`${i*0.15}s`} repeatCount="indefinite"/>
            </line>
          ))}
        </>}
      </svg>
    ),
    ocean: (
      <svg viewBox="0 0 400 320" style={{width:"100%",maxWidth:420,display:"block",margin:"0 auto"}}>
        {/* Moon */}
        <circle cx="310" cy="60" r="30" fill={theme.colors.accent} opacity="0.08">
          <animate attributeName="opacity" values="0.06;0.12;0.06" dur="6s" repeatCount="indefinite"/></circle>
        <circle cx="310" cy="60" r="22" fill={theme.colors.accent} opacity="0.04"/>
        {/* Waves */}
        {[{y:220,o:0.15,d:8,a:12},{y:240,o:0.12,d:10,a:10},{y:260,o:0.09,d:12,a:8},{y:280,o:0.06,d:14,a:6}].map((w,i)=>(
          <path key={i} d={`M-50,${w.y} Q50,${w.y-w.a} 150,${w.y} Q250,${w.y+w.a} 350,${w.y} Q450,${w.y-w.a} 500,${w.y} L500,320 L-50,320Z`}
            fill={theme.colors.accent} opacity={w.o}>
            <animateTransform attributeName="transform" type="translate" values={`0,0;${-30+i*10},${i*2};0,0`} dur={`${w.d}s`} repeatCount="indefinite"/>
          </path>
        ))}
        {/* Reflection shimmer */}
        <ellipse cx="310" cy="250" rx="20" ry="40" fill={theme.colors.accent} opacity="0.04">
          <animate attributeName="rx" values="15;25;15" dur="4s" repeatCount="indefinite"/>
          <animate attributeName="opacity" values="0.02;0.06;0.02" dur="4s" repeatCount="indefinite"/></ellipse>
        {/* Stars */}
        {[{x:50,y:30},{x:120,y:50},{x:200,y:25},{x:80,y:80},{x:260,y:45}].map((s,i)=>(
          <circle key={i} cx={s.x} cy={s.y} r="1.2" fill={theme.colors.particleAlt} opacity="0.3">
            <animate attributeName="opacity" values="0.1;0.5;0.1" dur={`${2+i*0.5}s`} begin={`${i*0.4}s`} repeatCount="indefinite"/></circle>
        ))}
        {isBreak && <>
          {/* Gentle tide overlay */}
          <path d="M0,300 Q100,285 200,295 Q300,305 400,290 L400,320 L0,320Z" fill={theme.colors.accent} opacity="0.06">
            <animate attributeName="d" values="M0,300 Q100,285 200,295 Q300,305 400,290 L400,320 L0,320Z;M0,295 Q100,305 200,290 Q300,285 400,300 L400,320 L0,320Z;M0,300 Q100,285 200,295 Q300,305 400,290 L400,320 L0,320Z" dur="6s" repeatCount="indefinite"/>
          </path>
        </>}
      </svg>
    ),
    mountain: (
      <svg viewBox="0 0 400 320" style={{width:"100%",maxWidth:420,display:"block",margin:"0 auto"}}>
        {/* Distant peaks */}
        <polygon points="0,280 80,140 160,280" fill={theme.colors.bg3} opacity="0.3"/>
        <polygon points="100,280 200,100 300,280" fill={theme.colors.bg4} opacity="0.4"/>
        <polygon points="220,280 320,130 400,280" fill={theme.colors.bg3} opacity="0.35"/>
        {/* Snow caps */}
        <polygon points="200,100 185,140 215,140" fill={theme.colors.accent} opacity="0.08"/>
        <polygon points="320,130 308,158 332,158" fill={theme.colors.accent} opacity="0.06"/>
        {/* Clouds */}
        {[{x:60,y:100,s:1},{x:250,y:80,s:0.8},{x:150,y:120,s:0.6}].map((c,i)=>(
          <g key={i} opacity="0.06" transform={`translate(${c.x},${c.y}) scale(${c.s})`}>
            <ellipse cx="0" cy="0" rx="40" ry="12" fill={theme.colors.text}>
              <animateTransform attributeName="transform" type="translate" values="0,0;20,0;0,0" dur={`${15+i*5}s`} repeatCount="indefinite"/>
            </ellipse>
          </g>
        ))}
        {/* Mist layers */}
        <rect x="0" y="200" width="400" height="40" fill={theme.colors.accent} opacity="0.03">
          <animate attributeName="opacity" values="0.02;0.05;0.02" dur="8s" repeatCount="indefinite"/></rect>
        {isBreak && <>
          {/* Snow particles for break */}
          {Array.from({length:15}).map((_,i)=>(
            <circle key={`s${i}`} cx={20+i*26} cy="-5" r={1+((i*7)%10)/10} fill={theme.colors.text} opacity="0.2">
              <animateMotion path={`M0,0 Q${i%2?10:-10},160 ${i%2?-5:5},330`} dur={`${4+i*0.3}s`} begin={`${i*0.4}s`} repeatCount="indefinite"/>
            </circle>
          ))}
        </>}
      </svg>
    ),
    desert: (
      <svg viewBox="0 0 400 320" style={{width:"100%",maxWidth:420,display:"block",margin:"0 auto"}}>
        {/* Sun/moon */}
        <circle cx="320" cy="80" r="35" fill={theme.colors.accent} opacity="0.06">
          <animate attributeName="opacity" values="0.04;0.1;0.04" dur="8s" repeatCount="indefinite"/></circle>
        <circle cx="320" cy="80" r="25" fill={theme.colors.accent} opacity="0.03"/>
        {/* Dunes */}
        <path d="M-20,280 Q80,230 180,260 Q280,290 380,240 Q420,225 440,260 L440,320 L-20,320Z" fill={theme.colors.bg4} opacity="0.3">
          <animate attributeName="d" values="M-20,280 Q80,230 180,260 Q280,290 380,240 Q420,225 440,260 L440,320 L-20,320Z;M-20,278 Q80,232 180,258 Q280,288 380,242 Q420,227 440,258 L440,320 L-20,320Z;M-20,280 Q80,230 180,260 Q280,290 380,240 Q420,225 440,260 L440,320 L-20,320Z" dur="12s" repeatCount="indefinite"/>
        </path>
        <path d="M-20,300 Q100,260 200,285 Q300,310 400,270 L400,320 L-20,320Z" fill={theme.colors.bg3} opacity="0.2"/>
        {/* Heat shimmer */}
        <rect x="50" y="180" width="300" height="3" rx="1.5" fill={theme.colors.accent} opacity="0.04">
          <animate attributeName="width" values="280;320;280" dur="5s" repeatCount="indefinite"/>
          <animate attributeName="opacity" values="0.02;0.06;0.02" dur="5s" repeatCount="indefinite"/></rect>
        {isBreak && <>
          {/* Stars for desert night break */}
          {Array.from({length:20}).map((_,i)=>(
            <circle key={`st${i}`} cx={15+i*19} cy={20+((i*37)%80)} r={0.8+((i*13)%10)/12.5} fill={theme.colors.particleAlt} opacity="0.15">
              <animate attributeName="opacity" values="0.05;0.35;0.05" dur={`${2+i*0.3}s`} begin={`${i*0.2}s`} repeatCount="indefinite"/></circle>
          ))}
        </>}
      </svg>
    ),
  };
  return scenes[theme.id] || scenes.forest;
};

/** The scene is decoration: hidden from assistive technology, and still when motion is reduced. */
export function NatureScene(props) {
  const ref = useRef(null);
  const reduced = usePrefersReducedMotion();
  useEffect(() => {
    const svg = ref.current?.querySelector('svg');
    if (!svg) return;
    if (reduced) { svg.pauseAnimations?.(); svg.setCurrentTime?.(2); } else svg.unpauseAnimations?.();
  }, [reduced, props.theme.id, props.type]);
  return <div ref={ref} aria-hidden="true"><NatureSceneInner {...props} /></div>;
}
