export const highlandLightGLSL=/*glsl*/`
uniform float lightEnabled,lightDirect,lightDebug,shadowEnabled;
uniform sampler2D highlandField,rockContact,solarField;
uniform vec2 rockCentre;
vec4 highlandAt(vec2 xz){
  return textureLod(highlandField,vec2(.5)+.5*xz/(340.+abs(xz)),0.);
}
float highlandHeightAt(vec4 data){return (data.r*65280.+data.g*255.)/65535.*768.-64.;}
vec2 localRockShadows(vec2 xz){
  vec2 uv=(xz-rockCentre)/72.+.5;
  float edge=1.-smoothstep(.37,.49,max(abs(uv.x-.5),abs(uv.y-.5)));
  return textureLod(rockContact,clamp(uv,vec2(0.),vec2(1.)),0.).rg*edge;
}
vec4 solarAt(vec2 xz){
  return textureLod(solarField,clamp(xz/4608.+.5,vec2(0.),vec2(1.)),0.);
}
float solarEdge(vec2 xz){
  return 1.-smoothstep(2050.,2290.,max(abs(xz.x),abs(xz.y)));
}
`;
