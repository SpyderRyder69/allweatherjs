export const highlandLightGLSL=/*glsl*/`
uniform float lightEnabled,lightDirect;
uniform sampler2D highlandField,rockContact;
uniform vec2 rockCentre;
vec4 highlandAt(vec2 xz){
  return textureLod(highlandField,vec2(.5)+.5*xz/(340.+abs(xz)),0.);
}
float highlandHeightAt(vec4 data){return (data.r*65280.+data.g*255.)/65535.*768.-64.;}
float localRockContact(vec2 xz){
  vec2 uv=(xz-rockCentre)/72.+.5;
  float edge=1.-smoothstep(.37,.49,max(abs(uv.x-.5),abs(uv.y-.5)));
  return textureLod(rockContact,clamp(uv,vec2(0.),vec2(1.)),0.).r*edge;
}
// Log-spaced world-space horizon tracing: short rays see slopes and tree
// crowns; long rays see ridges. No view-dependent screen-space shadows.
float highlandShadow(vec3 p,vec3 sunDir,float softness){
  float shade=0.;
  for(int i=0;i<9;i++){
    float t=3.2*pow(2.07,float(i));
    vec4 h=highlandAt(p.xz+sunDir.xz*t);
    float top=highlandHeightAt(h)+h.b*32.;
    float gap=top-p.y-sunDir.y*t;
    float penumbra=.25+t*(.013+.025*softness);
    shade=max(shade,smoothstep(-penumbra,penumbra,gap-.19));
  }
  return shade;
}
`;
