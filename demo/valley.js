import * as T from 'three';
import {airProfile,aerialPerspective} from '../src/air.js';
import {shadowLookup,airShafts} from '../src/sky.js';
import {skyReflection} from '../src/clouds/reflection.js';
import {needles} from './needles.js';
import {ridge,relief,lake,firs,treeCover} from './terrain.js';
import {seasonLight} from './season-light.js';
import {frameTree} from './overlook.js';
import {stormBendGLSL,writeStormUniforms} from '../src/storm-front.js';
import {soakedAir} from '../src/clouds/curtain.js';
import {createMistBanks} from '../src/mist.js';
import {highlandLightGLSL} from './highland-light-shader.js';
import {createPhotonRig,updatePhotonRig,photonWaterWeather} from './photon.js';
import {createDetailTexture,materialDetailGLSL} from './material-detail.js';
import {createValleyLight,valleyPhoton} from './unity-light.js';

// Pressure reaches each crown after the light. The short, damped motion is
// evaluated from the strike age, so seeking and pausing have the same pose.
export const crownMotion=stormBendGLSL+/*glsl*/`
uniform vec4 impactWave;
vec2 crownBend(vec2 rootXZ){
  vec2 bend=stormBend(rootXZ);
  if(impactWave.w<=0.)return bend;
  vec2 delta=rootXZ-impactWave.xy;
  float radius=length(delta);
  float age=impactWave.z-radius/343.;
  if(age>0.&&age<1.6){
    float falloff=1./(1.+radius*(.018+.00036*radius));
    float flex=sin(15.*age)*exp(-4.6*age)*falloff;
    bend+=delta/max(1.,radius)*(.135*impactWave.w*flex);
  }
  return bend;
}`;

const vertexShader=/*glsl*/`
#ifdef FIR
attribute vec4 root;
attribute vec3 grain;
varying vec2 tile;
uniform vec2 wind;
uniform float time;
${crownMotion}
#endif
#ifdef GRASS
attribute vec4 root;
attribute vec3 grain;
attribute vec2 meadowSlope;
attribute vec3 meadowFresh,meadowDry;
varying vec3 meadowPigment;
uniform vec2 wind;
uniform float time,foliage,snow;
${crownMotion}
#endif
#ifdef STONE
attribute vec3 stoneColour;
attribute float stoneOcclusion;
varying float rockSelf;
#ifdef FLIGHT_STONE
attribute vec3 stoneAnchor;
#endif
varying vec3 stonePigment;
#endif
varying vec3 site,n;
varying float green;
void main(){
  site=position;
  green=1.;
  n=normal;
  #ifdef STONE
    stonePigment=stoneColour;
    rockSelf=stoneOcclusion;
    #ifdef FLIGHT_STONE
      float detail=1.-smoothstep(32.,56.,length(cameraPosition-stoneAnchor));
      site=mix(stoneAnchor,position,detail);
    #endif
  #endif
  #ifdef FIR
    float a=6.28*grain.x+position.y*grain.z*.085;
    vec2 side=mat2(cos(a),-sin(a),sin(a),cos(a))*position.xz;
    float sway=sin(dot(root.xz,vec2(.17,.14))+time*1.7);
    site.xz=side*(.76+grain.z*.58)+(wind*.0023*sway+crownBend(root.xz))*position.y*position.y;
    n=normalize(vec3(side.x,0.,side.y))*sign(uv.x-.5);
    site=site*root.w+root.xyz;
    green=.63+grain.y*.68;
    tile=vec2((uv.x+floor(grain.x*4.))*.25,uv.y);
  #endif
  #ifdef GRASS
    float a=6.28*grain.x;
    mat2 turn=mat2(cos(a),-sin(a),sin(a),cos(a));
    vec2 side=turn*position.xz;
    float sway=sin(dot(root.xz,vec2(.72,.64))+time*2.2);
    float height=max(0.,position.y);
    float cover=1.-.75*smoothstep(.2,.98,snow);
    #ifdef FLOWER
      float presence=(1.-smoothstep(1.6,3.,foliage))*(1.-smoothstep(.48,.92,snow));
      cover*=presence;
    #endif
    vec2 bend=(wind*.022*sway+crownBend(root.xz))*height*height*cover;
    vec3 local=vec3(side.x+bend.x,position.y*cover+dot(side,meadowSlope),side.y+bend.y);
    #ifdef FLOWER
      local*=presence;
    #endif
    site=local*root.w+root.xyz;
    vec2 normalSide=turn*normal.xz;
    n=normalize(vec3(normalSide.x,normal.y,normalSide.y));
    green=.81+grain.y*.30;
    float cure=max(grain.z,.69*smoothstep(1.,3.,foliage));
    meadowPigment=mix(meadowFresh,meadowDry,cure);
  #endif
  gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
}`;

const fragmentShader=/*glsl*/`
varying vec3 site,n;
varying float green;
uniform float time,night,wet,mist,snow,flurry,glow,power;
uniform float foliage;
#ifdef STONE
varying vec3 stonePigment;
varying float rockSelf;
#endif
#ifdef GRASS
varying vec3 meadowPigment;
#endif
uniform vec3 stroke,channelAxis;
uniform vec4 discharge;
uniform vec3 sun,beam,horizon;
uniform vec4 layers;
#ifdef WATER
  uniform mat3 toView;
  ${skyReflection}
#else
  uniform mat3 toView;
  ${skyReflection}
  uniform sampler2D stands;
  vec2 canopyAt(vec2 xz){
    return textureLod(stands,vec2(.5)+.67*xz/(310.+abs(xz)),0.).rg;
  }
#endif
#ifdef FIR
  varying vec2 tile;
  uniform sampler2D firAtlas;
#endif
${aerialPerspective}
${shadowLookup}
${airShafts}
#ifdef HIGHLAND_LIGHT
${highlandLightGLSL}
  uniform float photonEnabled;
  uniform vec3 photonSun,photonSky,photonGround,photonAir;
  ${materialDetailGLSL}
#endif
#ifdef WATER
#else
  uniform float passing,skyFill,localRain;
  ${soakedAir}
#endif
float hash(vec2 p){
  vec3 r=fract(p.xyx*vec3(.1031,.0832,.0973));
  r+=dot(r,r.yxz+25.37);
  return fract((r.x+r.z)*r.y);
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
             mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
}
void main(){
  vec3 ray=site-cameraPosition;
  float d=length(ray);
  ray/=max(d,.001);
  vec3 N=normalize(n);
  #ifdef FIR
    vec4 tuft=texture2D(firAtlas,tile);
    float threshold=mix(.39,.21,smoothstep(115.,670.,d));
    if(tuft.a<threshold)discard;
    vec3 profile=tuft.rgb/max(.03,tuft.a);
    vec3 plane=normalize(vec3(-n.z,0.,n.x))*sign(dot(vec3(n.z,0.,-n.x),ray));
    float nx=2.*profile.g-1.;
    N=normalize(N*nx+plane*sqrt(max(.02,1.-nx*nx))+vec3(0.,2.*profile.b-.76,0.));
  #endif
  float thick=1.-cloudShadow(site);
  float forward=max(0.,dot(ray,sun));
  float facing=max(0.,dot(N,sun));
  float solar=power*thick;
  float sunlit=solar*(.16+1.94*facing);
  vec3 light=mix(vec3(.39,.55,.98),vec3(.102,.13,.29),night);
  vec3 ll=beam*vec3(1.,.98,.86);
  vec3 col;
  #ifdef HIGHLAND_LIGHT
    float photonVisibility=1.;
    float photonAO=1.;
  #endif
  #ifdef WATER
    vec2 x=site.xz;
    float chop=noise(vec2(x.x*.98,x.y*3.1-time))-.5;
    float ripples=noise(vec2(x.x*.57-.34*time,x.y*2.7+time*.9))-.5;
    N=normalize(vec3(chop*.182,1.,.082*ripples));
    vec3 R=reflect(ray,N);
    float h=max(0.,dot(R,sun));
    vec3 reflected=weatherReflection(toView*R);
    float fresnel=.026+.974*pow(1.-clamp(-dot(ray,N),0.,1.),5.);
    float shore=smoothstep(.003,.128,R.y);
    vec3 body=horizon*vec3(.064,.102,.136)*(.72+.28*thick);
    vec3 surface=min(reflected,vec3(3.))*vec3(.65,.78,.966);
    col=mix(body,surface,fresnel*shore)*(.95+.22*chop+.18*ripples);
    col+=ll*solar*(pow(h,98.)*.47+pow(h,796.)*5.2+pow(h,3310.)*27.);
    // Intersect the reflected ray with the vertical extent of the strike.
    // Each wavelet sees a different part of the tilted channel.
    if(glow>.0001){
      vec3 delta=stroke-site;
      float reach=length(delta.xz)/max(.01,length(R.xz));
      float along=clamp((reach*R.y-delta.y)/discharge.w,0.,1.);
      vec3 toBolt=delta+channelAxis*along;
      float alignment=clamp(dot(R,toBolt/max(.001,length(toBolt))),0.,1.);
      float stripe=pow(alignment,2060.)+.139*pow(alignment,142.);
      float hot=discharge.x+.49*discharge.y+.091*discharge.z;
      col+=vec3(.54,.71,1.)*shore*(fresnel+.13)*stripe*hot*7.3;
    }
  #else
    float field=noise(site.xz*.08);
    float patches=noise(site.zx*.027+field*.43);
    float detail=noise(site.xz*.634);
    float soil=field*.31+patches*.43+detail*.26;
    vec3 albedo=mix(vec3(.009,.028,.017),vec3(.052,.073,.021),soil);
    #ifdef FIR
      float crown=profile.r*(.79+.41*detail);
      albedo=mix(vec3(.022,.054,.038),vec3(.176,.207,.061),smoothstep(.21,.98,soil));
      albedo*=green*(.205+.925*crown*crown);
      sunlit+=solar*(1.11*pow(forward,6.)+.78)*(1.-facing)*smoothstep(.48,.92,crown);
      light*=.245+.67*crown+.085*N.y;
    #else
      float relief=noise(site.xz*.272+patches);
      albedo*=.32+1.1*smoothstep(.24,.83,relief);
      light*=.56+.51*N.y;
      sunlit*=.6+.58*soil;
      #ifdef HIGHLAND_LIGHT
      if(foliage>=0.&&d<720.&&lightEnabled<.5){
      #else
      if(foliage>=0.&&d<720.){
      #endif
        float veil=1.-smoothstep(425.,720.,d);
        float contact=canopyAt(site.xz).r;
        float shade=contact;
        for(int i=1;i<=5;i++){
          float p=float(i);
          float stepM=(.96+.38*p)*p/(.39+max(0.,sun.y)*.59);
          float height=canopyAt(site.xz+sun.xz*stepM).g*20.;
          shade=max(shade,smoothstep(.4,4.,height-sun.y*stepM)*(1.-.058*p));
        }
        light*=1.-.6*contact*veil;
        sunlit*=1.-.91*shade*veil;
      }
    #endif
    if(foliage==2.){
      float stand=smoothstep(.33,.63,.36*noise(site.xz*.011)+.46*patches+.18*field);
      float red=smoothstep(.24,.77,.71*field+.29*detail);
      vec3 oak=mix(vec3(.62,.226,.03),vec3(.297,.048,.009),red);
      albedo=mix(albedo,oak*(.09+3.46*albedo.g),stand);
      sunlit+=solar*stand*pow(forward,4.)*.88;
    }else if(foliage==1.){
      albedo*=vec3(1.51,1.7,1.48);
      sunlit+=solar*pow(forward,3.)*.52;
    }else if(foliage==0.)albedo*=vec3(1.32,1.37,1.18);
    #ifdef HIGHLANDS
      // World-scale meadow patches, close grass flecks and exposed stone.
      float meadow=noise(site.xz*.055);
      float tussock=noise(site.xz*1.8);
      float closeDetail=1.-smoothstep(15.,75.,d);
      float blade=noise(site.xz*vec2(12.,4.));
      float rock=smoothstep(.30,.69,(1.-N.y)*1.8+.46*noise(site.xz*.47)+.16*field);
      vec3 lush=mix(vec3(.022,.061,.013),vec3(.115,.19,.039),smoothstep(.13,.85,meadow*.65+patches*.35));
      lush*=.72+.48*tussock+closeDetail*.37*(blade-.45);
      #ifdef HIGHLAND_LIGHT
        if(photonEnabled>.5){
          // Reflectance values calibrated to mixed green and dry meadow,
          // not a blanket colour grade. Keep original patch/noise fields.
          lush=mix(vec3(.031,.051,.018),vec3(.099,.143,.044),smoothstep(.13,.85,meadow*.65+patches*.35));
          lush*=.78+.40*tussock+closeDetail*.27*(blade-.45);
        }
      #endif
      if(foliage==2.)lush=mix(lush,lush*vec3(1.58,.83,.53),.55);
      if(foliage==3.)lush*=vec3(.88,.76,.63);
      vec3 stone=mix(vec3(.063,.068,.061),vec3(.24,.235,.19),noise(site.xz*2.9));
      albedo=mix(lush,stone,rock);
      #ifdef GRASS
        float blend=1.-smoothstep(13.,28.,length(site.xz));
        albedo=mix(lush,meadowPigment*green*.72,blend*.74);
        #ifdef FLOWER
          albedo=meadowPigment*green;
        #endif
        sunlit+=solar*.33*pow(forward,3.);
      #endif
    #endif
    #ifdef STONE
      // GeoloJS supplies the mineral colour; use the same atmospheric and
      // cloud lighting as the surrounding terrain, not a separate light rig.
      float grain=noise(site.xz*18.+site.y*7.);
      albedo=stonePigment*(.76+.32*grain*(1.-smoothstep(6.,13.,d)));
      light*=.85+.15*max(0.,N.y);
    #endif
    #ifdef HIGHLAND_LIGHT
      if(lightEnabled>.5||lightDebug>.5){
        vec4 solarData=solarAt(site.xz);
        float groundShade=solarData.b*solarEdge(site.xz);
        vec2 rockShade=localRockShadows(site.xz);
        #ifdef FIR
          float shadow=smoothstep(.8,3.8,highlandHeightAt(solarData)-site.y)*solarEdge(site.xz);
        #else
          float shadow=max(groundShade,rockShade.g);
        #endif
        #ifdef STONE
          // Rock sides face the real sun; suppress the ambient floor on
          // the dark face rather than leaving bright unlit granite.
          float faceShade=1.-smoothstep(-.18,.48,dot(N,sun));
          shadow=max(groundShade,faceShade*.92);
        #endif
        float shadowAmount=shadow*lightDirect*max(shadowEnabled,lightDebug);
        float directVisibility=1.-.98*shadowAmount;
        // Occlusion belongs to the direct beam, not the entire sky fill.
        // Dark rock faces already use their actual surface normal.
        photonVisibility=1.-shadow*shadowEnabled;
        #ifdef STONE
          photonVisibility=1.-groundShade*shadowEnabled;
        #endif
        if(lightDebug>.5){
          gl_FragColor=vec4(vec3(1.-shadowAmount),1.);
          return;
        }
        light*=1.-.57*shadowAmount;
        #ifdef FIR
          // Crown interior and lower branches retain diffuse light; the
          // sun-facing outer needles and native backscatter stay luminous.
          float crownAO=(1.-smoothstep(.24,.85,crown))*(.45+.55*(1.-facing));
          photonAO=1.-.52*crownAO;
          light*=1.-.46*crownAO;
          sunlit*=1.-.32*crownAO*lightDirect;
        #else
          float contact=highlandAt(site.xz).a;
          float stoneContact=rockShade.r;
          #ifdef STONE
            photonAO=(1.-.32*contact)*(1.-.55*rockSelf);
            light*=1.-.48*contact;
            light*=1.-.62*rockSelf;
            sunlit*=1.-.27*rockSelf*lightDirect;
          #else
            photonAO=1.-max(.52*contact,.62*stoneContact);
            light*=1.-max(.48*contact,.58*stoneContact);
          #endif
        #endif
        sunlit*=directVisibility;
        solar*=directVisibility;
      }
    #endif
    float cap=smoothstep(.08,.81,snow*(N.y+.45+.33*detail));
    if(foliage==3.){
      cap=smoothstep(.3,1.19,snow*(N.y+.19+.45*detail));
      light*=.47+.48*patches+.41*field;
      #ifdef FIR
        light*=.39+.68*crown;
      #endif
    }
    #ifdef STONE
      // Snow collects on upward surfaces, not the vertical rock sides.
      cap=smoothstep(.22,.83,snow*(.14+.86*max(0.,N.y)+.20*detail));
    #endif
    col=mix(albedo*(1.-wet*.41),vec3(.59,.66,.82),cap);
    col*=light+ll*sunlit*1.26;
    #ifdef STONE
      float sheen=pow(max(0.,dot(reflect(ray,N),sun)),28.);
      col+=ll*solar*wet*sheen*.12*(1.-cap);
    #endif
    #ifdef HIGHLAND_LIGHT
      if(photonEnabled>.5){
        // Shared linear irradiance: oriented diffuse sky and ground bounce,
        // direct sunlight at actual incidence, leaf transmission only.
        float roughness=.87;
        float materialFade=0.;
        vec3 materialF0=vec3(.038);
        if(materialEnabled>.5){
          #ifdef STONE
            materialFade=1.-smoothstep(10.,42.,d);
            if(materialFade>.001){
              // World-anchored triplanar mineral structure, no UV seams.
              vec3 w=abs(N);w*=w;w*=w;w/=max(.001,w.x+w.y+w.z);
              float lod=materialLod(d,abs(dot(N,ray)),.24);
              vec4 mx=textureLod(materialTile,site.yz*.79,lod);
              vec4 my=textureLod(materialTile,site.xz*.79+vec2(.23,.57),lod);
              vec4 mz=textureLod(materialTile,site.xy*.79+vec2(.62,.31),lod);
              vec4 grains=mx*w.x+my*w.y+mz*w.z;
              vec3 grad=vec3(0.,mx.r-.5,mx.g-.5)*w.x+
                vec3(my.r-.5,0.,my.g-.5)*w.y+vec3(mz.r-.5,mz.g-.5,0.)*w.z;
              grad-=N*dot(N,grad);
              N=normalize(N-grad*1.65*materialFade*(1.-cap*.88));
              float mineral=grains.b;
              vec3 tint=mix(vec3(.68,.69,.65),vec3(1.32,1.26,1.12),smoothstep(.25,.76,mineral));
              albedo*=mix(vec3(1.),tint,materialFade);
              roughness=mix(.85,mix(.58,.91,grains.a),materialFade);
              materialF0=mineralF0(albedo);
            }
          #else
            #ifdef HIGHLANDS
              #ifdef GRASS
                // Thick roots retain diffuse light, exposed blades transmit.
                albedo*=mix(vec3(.92,.96,.89),vec3(1.04,1.02,.96),smoothstep(.2,.8,detail));
              #else
                materialFade=1.-smoothstep(11.,52.,d);
                if(materialFade>.001){
                  vec4 grain=textureLod(materialTile,site.xz*.43,materialLod(d,abs(dot(N,ray)),.15));
                  vec3 grad=vec3(grain.r-.5,0.,grain.g-.5);
                  grad-=N*dot(N,grad);
                  N=normalize(N-grad*.95*materialFade*(1.-cap*.9));
                  float exposed=smoothstep(.51,.76,.48*grain.b+.3*tussock+.22*patches);
                  vec3 earth=mix(vec3(.048,.035,.021),vec3(.115,.085,.052),grain.b);
                  albedo=mix(albedo,earth,exposed*materialFade*.53*(1.-rock));
                  albedo*=1.+(grain.b-.5)*.52*materialFade;
                  roughness=mix(.88,.69+.23*grain.a,materialFade);
                }
              #endif
            #endif
            #ifdef VALLEY
              // UNITY: the shared MATERIAL tile on Valley's own scale —
              // one world-space lookup, longer fade than the meadow plot.
              materialFade=1.-smoothstep(14.,64.,d);
              if(materialFade>.001){
                vec4 vGrain=textureLod(materialTile,site.xz*.30,materialLod(d,abs(dot(N,ray)),.11));
                vec3 vGrad=vec3(vGrain.r-.5,0.,vGrain.g-.5);
                vGrad-=N*dot(N,vGrad);
                N=normalize(N-vGrad*.8*materialFade);
                float vExposed=smoothstep(.52,.78,.48*vGrain.b+.3*detail+.22*patches);
                vec3 vEarth=mix(vec3(.052,.038,.022),vec3(.12,.088,.05),vGrain.b);
                albedo=mix(albedo,vEarth,vExposed*materialFade*.5);
                albedo*=1.+(vGrain.b-.5)*.46*materialFade;
                // UNITY fix: Valley's albedo was calibrated for the
                // saturated legacy fill; restore its chroma and depth
                // under the neutral PHOTON irradiance.
                float vLuma=dot(albedo,vec3(.2126,.7152,.0722));
                albedo=mix(vec3(vLuma),albedo,1.38)*.94;
                roughness=mix(.88,.7+.22*vGrain.a,materialFade);
              }
            #endif
            #ifdef FIR
              // Use the original needle atlas as an inexpensive crown cavity term.
              float needles=smoothstep(.18,.84,crown);
              photonAO*=mix(.74,1.,needles);
              albedo*=mix(vec3(.86,.9,.85),vec3(1.07,1.04,.96),needles);
            #endif
          #endif
        }
        float up=clamp(N.y*.5+.5,0.,1.);
        vec3 indirect=mix(photonGround,photonSky,up)*photonAO;
        #ifdef VALLEY
          // UNITY fix: a slightly quieter sky fill lets the solar sweep's
          // self-shadowing read on Valley slopes instead of washing flat.
          indirect*=.85;
        #endif
        #ifdef FIRVALLEY
          indirect*=.85;
        #endif
        float incidence=max(0.,dot(N,sun));
        float scatter=0.;
        #ifdef FIR
          float leafExposure=smoothstep(.24,.9,crown);
          incidence=mix(incidence,clamp(dot(N,sun)*.64+.36,0.,1.),.43);
          scatter=.24*pow(forward,4.)*leafExposure*(1.-facing);
          if(materialEnabled>.5)scatter*=mix(.72,1.24,leafExposure);
          float leafLuma=dot(albedo,vec3(.2126,.7152,.0722));
          albedo=mix(vec3(leafLuma),albedo,.73);
          #ifdef FIRVALLEY
            // UNITY fix: the needle desaturation above is balanced for
            // Highlands' meadow palette; Valley crowns kept their legacy
            // saturation and read pale sage without this restore.
            albedo=mix(vec3(leafLuma),albedo,1.5)*.93;
          #endif
        #endif
        #ifdef GRASS
          incidence=clamp(dot(N,sun)*.72+.28,0.,1.);
          scatter=.25*pow(forward,4.)*(1.-facing);
          float grassLuma=dot(albedo,vec3(.2126,.7152,.0722));
          albedo=mix(vec3(grassLuma),albedo,.83);
        #endif
        #ifdef STONE
          float mineralLuma=dot(albedo,vec3(.2126,.7152,.0722));
          albedo=mix(vec3(mineralLuma),albedo,.76);
        #endif
        vec3 diffuse=mix(albedo*(1.-wet*.36),vec3(.75,.77,.79),cap);
        vec3 directBeam=photonSun*thick*photonVisibility;
        col=diffuse*(indirect+directBeam*incidence);
        col+=diffuse*directBeam*scatter*vec3(1.11,1.,.72);
        #ifdef STONE
          float nh=max(0.,dot(reflect(ray,N),sun));
          if(materialEnabled>.5){
            float r=mix(roughness,.36,wet*.76)*(1.-cap)+cap*.87;
            float fresnel=pow(1.-max(0.,dot(normalize(-ray+sun+vec3(.00001)),-ray)),5.);
            vec3 F=mix(materialF0,vec3(1.),fresnel);
            col+=directBeam*F*mineralSpec(N,-ray,sun,r)*(1.-cap)*materialFade;
            col+=directBeam*wet*pow(nh,36.)*.09*(1.-cap)*incidence*(1.-materialFade);
          }else col+=directBeam*wet*pow(nh,36.)*.09*(1.-cap)*incidence;
        #endif
        #ifdef VALLEY
          // UNITY: wet soil/rock sheen for the watershed, sun- and
          // view-dependent like the Highlands stone term.
          float vNh=max(0.,dot(reflect(ray,N),sun));
          col+=directBeam*wet*pow(vNh,36.)*.09*(1.-cap)*max(0.,dot(N,sun));
        #endif
        #ifdef VALLEY
          // UNITY fix: Valley's dark forest albedo sat under the meadow-
          // calibrated neutral irradiance and lost its chroma; restore
          // saturation in the material itself (not a frame grade).
          float pLuma=dot(col,vec3(.2126,.7152,.0722));
          col=mix(vec3(pLuma),col,1.22);
        #endif
        #ifdef FIRVALLEY
          float fLuma=dot(col,vec3(.2126,.7152,.0722));
          col=mix(vec3(fLuma),col,1.22);
        #endif
      }else{
        col*=mix(skyFill,1.,thick*power);
      }
    #else
      col*=mix(skyFill,1.,thick*power);
    #endif
    if(passing>0.){
      vec2 veil=groundShower(site-cameraPosition);
      col*=1.-passing*veil.x*.34;
      col=mix(col,rainDistanceColour(horizon,veil.x,veil.y),passing*.65*veil.y);
    }
    if(glow>.0001){
      vec3 foot=stroke-site;
      float along=clamp(-dot(foot,channelAxis)/max(1.,dot(channelAxis,channelAxis)),.064,1.);
      vec3 path=foot+channelAxis*along;
      vec3 towards=normalize(path);
      float incidence=max(0.,dot(N,towards));
      float near=1./(1.+.000112*dot(path,path));
      float pool=1./(1.+.00321*dot(foot,foot));
      float skyBounce=(.26+.73*max(0.,N.y))*glow;
      float backlit=pow(max(0.,dot(towards,ray)),4.);
      float glint=pow(max(0.,dot(reflect(ray,N),towards)),29.);
      // The direct stroke lights the upper needles. A wet, broken specular
      // lobe and the shaded floor retain relief inside the contact pool.
      #ifdef FIR
        float exposed=(.38+.69*crown)*(.48+.52*smoothstep(.04,.87,tile.y));
        float rim=(.19+.81*backlit)*crown*(1.-incidence);
      #else
        float exposed=(.27+.54*soil)*(1.-.86*canopyAt(site.xz).r);
        float rim=0.;
      #endif
      float energy=(.1+incidence+.35*backlit)*(24.*discharge.x+4.4*discharge.z)*near;
      float flash=exposed*(energy+pool*discharge.y*(13.+55.*incidence));
      vec3 diffuse=(albedo+.004)*(skyBounce*1.21+flash);
      float sheen=wet*near*discharge.x*glint*(.27+2.7*exposed);
      float scatter=rim*(.25*near*discharge.x+.78*pool*discharge.y);
      col+=diffuse*vec3(.49,.69,1.)+vec3(.75,.86,1.)*(sheen+scatter);
    }
  #endif
  float tr=weatherTransmission(layers,d,cameraPosition.y,site.y);
  vec3 cool=mix(vec3(.061,.13,.255),vec3(.017,.028,.049),night);
  #ifdef WATER
  #else
    cool*=mix(1.,skyFill,.79);
  #endif
  #ifdef HIGHLAND_LIGHT
    if(photonEnabled>.5){
      // Beer-Lambert transmittance from the existing weather layers; the
      // in-scattered spectrum approaches the same atmospheric horizon.
      vec3 air=photonAir+photonSun*(.045*pow(forward,9.)*(1.-mist));
      #ifdef VALLEY
        // UNITY fix: photonAir is the bright horizon colour. Over
        // Highlands' bright meadow that lift is gentle; over Valley's
        // dark forest it veils every distance, foreground included.
        // Valley's in-scatter is deeper and more chromatic, closer to
        // the legacy cool air its palette was tuned against.
        air=mix(vec3(dot(air,vec3(.2126,.7152,.0722))),air,1.3)*.48;
      #endif
      #ifdef FIRVALLEY
        air=mix(vec3(dot(air,vec3(.2126,.7152,.0722))),air,1.3)*.48;
      #endif
      col=mix(col,air,1.-tr);
    }else{
      col=weatherAir(col,horizon,cool,ll,tr,forward,power,mist);
    }
  #else
    col=weatherAir(col,horizon,cool,ll,tr,forward,power,mist);
  #endif
  #ifdef WATER
  #else
    if(glow>.001){
      vec3 toFoot=stroke-cameraPosition;
      float t=clamp(dot(toFoot,ray),0.,d);
      vec3 rel=ray*t-toFoot;
      float localMist=exp(-dot(rel,rel)*.000039);
      float reach=smoothstep(.0,.87,t/max(1.,length(toFoot)));
      vec2 offset=rel.xz-channelAxis.xz*clamp(rel.y/discharge.w,0.,1.);
      float shaft=exp(-dot(offset,offset)*.00009)*smoothstep(-2.,110.,rel.y);
      col+=vec3(.318,.439,1.)*reach*(.178*discharge.y*localMist+.259*glow*shaft);
    }
    // Through a rain curtain the most distant ridge approaches the same
    // scattered sky radiance as the ray just above it.
    if(localRain>.001&&d>160.){
      vec2 veil=groundShower(site-cameraPosition);
      float cover=smoothstep(160.,1320.,d)*veil.y;
      // This ray is on screen. Fading to the offscreen fallback here
      // would tint the outer edge of the rain when turning the camera.
      vec3 projected=toSky*(toView*ray);
      vec2 uv=projected.xy/max(.0001,projected.z);
      vec3 rainLight=textureLod(skyTexture,clamp(uv,vec2(0.),vec2(1.)),0.).rgb;
      col=mix(col,rainLight,.86*cover);
    }else if(passing>.001&&d>1230.){
      float aerial=passing*smoothstep(1230.,2740.,d)*(.36+.62*(1.-tr));
      col=mix(col,weatherReflection(toView*ray),aerial);
    }
  #endif
  col+=sunWindow(cameraPosition,ray,d,forward)*(cloudPath>0.?1.:.338);
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const uniform=value=>({value});
export function createValley(scene,sky,gpuMaterial,renderer,gpuPass,plant,profile){
  let film,banks,water,flightGrass,flightRocks,flightActive=false;
  const firAtlas=needles();
  const far=profile?.far??firs(true),near=profile?.near??firs(),stands=treeCover(near,far);
  // UNITY: Valley receives the same LIGHT/PHOTON/MATERIAL rig as Highlands,
  // built from its own terrain and stands (demo/unity-light.js). Highlands
  // still comes through the profile and is unchanged.
  const lighting=profile?.createLight?.()??createValleyLight(ridge,lake,near,far);
  if(lighting){lighting.enabled=true;lighting.photon=true;lighting.photonRig=createPhotonRig()}
  const detailTexture=lighting?createDetailTexture():null;
  if(lighting)lighting.material=true;
  const waterState={};
  let baselineFilm=false;
  const groundAt=profile?.groundAt??((x,z)=>Math.max(ridge(x,z),lake));
  const u={...sky.reflection,toView:uniform(new T.Matrix3()),layers:uniform(new T.Vector4()),firAtlas:uniform(firAtlas),stands:uniform(stands),...sky.shadowUniforms,time:uniform(0),wind:uniform(new T.Vector2()),
    stroke:uniform(new T.Vector3()),stormAxis:uniform(new T.Vector4()),stormTiming:uniform(new T.Vector4()),passing:uniform(0),
    skyFill:uniform(1),localRain:uniform(0),
    discharge:uniform(new T.Vector4(0,0,0,1)),channelAxis:uniform(new T.Vector3()),impactWave:uniform(new T.Vector4()),
    wet:uniform(0),night:uniform(0),mist:uniform(0),flurry:uniform(0),snow:uniform(0),glow:uniform(0),
    sun:uniform(new T.Vector3()),power:uniform(0),foliage:uniform(-1),
    beam:uniform(new T.Color()),horizon:uniform(new T.Color())};
  if(lighting)Object.assign(u,{lightEnabled:uniform(1),lightDirect:uniform(1),lightDebug:uniform(0),shadowEnabled:uniform(1),solarField:uniform(lighting.solar.texture),highlandField:uniform(lighting.field),rockContact:uniform(lighting.contact.texture),rockCentre:uniform(lighting.contact.centre)});
  if(lighting)Object.assign(u,{photonEnabled:uniform(1),photonSun:uniform(lighting.photonRig.sun),
    photonSky:uniform(lighting.photonRig.sky),photonGround:uniform(lighting.photonRig.ground),photonAir:uniform(lighting.photonRig.air),materialEnabled:uniform(1),materialTile:uniform(detailTexture)});
  const group=new T.Group();
  const tree=profile?undefined:plant&&frameTree(group,u,plant);
  scene.add(group);
  const makeMaterial=defines=>{if(lighting)defines={...defines,HIGHLAND_LIGHT:1};return gpuMaterial?gpuMaterial(fragmentShader,u,defines):new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:u,defines,side:T.DoubleSide})};
  function add(name,geometry,defines){
    const material=makeMaterial(defines);
    const mesh=new T.Mesh(geometry,material);
    mesh.name=name;mesh.frustumCulled=!!defines.STONE;group.add(mesh);
  }
  add(profile?'Highland meadow':'Watershed',profile?.geometry??relief(),profile?{HIGHLANDS:1}:{VALLEY:1});
  if(!profile)add('Reservoir',new T.PlaneGeometry(2970,3290).rotateX(-Math.PI*.5).translate(0,lake,-630),{WATER:1,VALLEY:1});
  add('Far stand',far,profile?{FIR:1}:{FIR:1,FIRVALLEY:1});
  add('Near stand',near,profile?{FIR:1}:{FIR:1,FIRVALLEY:1});
  if(profile?.rocks)for(const rock of profile.rocks)add('GeoloJS Highlands stone',rock,{HIGHLANDS:1,STONE:1});
  if(profile?.grass)for(const grass of profile.grass){
    const {species,lod,flower}=grass.userData;
    add('Meadow '+species+' '+lod,grass,flower?{HIGHLANDS:1,GRASS:1,FLOWER:1}:{HIGHLANDS:1,GRASS:1});
  }
  const grassLayer=profile?.createGrassLayer?.(!!renderer.isWebGPURenderer);
  if(grassLayer)group.add(grassLayer.group);
  function setFlight(enabled){
    if(!profile||enabled===flightActive)return;
    flightActive=enabled;
    if(enabled){
      flightGrass=profile.createFlightGrass?.(!!renderer.isWebGPURenderer);
      if(flightGrass)group.add(flightGrass.group);
      if(grassLayer)grassLayer.group.visible=false;
      flightRocks=profile.createFlightStoneStream(group,makeMaterial({HIGHLANDS:1,STONE:1,FLIGHT_STONE:1}));
    }else{
      flightGrass?.dispose();flightGrass=undefined;
      flightRocks?.dispose();flightRocks=undefined;
      if(grassLayer)grassLayer.group.visible=true;
    }
  }
  return {
    groundAt,setFlight,
    setMaterial(enabled){if(lighting){lighting.material=enabled;u.materialEnabled.value=enabled?1:0}},
    setPhoton(enabled){if(lighting){lighting.photon=enabled;u.photonEnabled.value=enabled?1:0}},
    setLighting(enabled){if(lighting){lighting.enabled=enabled;u.lightEnabled.value=enabled?1:0}},
    setShadowMode(mode){if(lighting){lighting.debug=mode==='debug';lighting.shadowEnabled=mode!=='off';if(lighting.shadowEnabled){lighting.enabled=true;u.lightEnabled.value=1}u.lightDebug.value=lighting.debug?1:0;u.shadowEnabled.value=lighting.shadowEnabled?1:0}},
    get shadowPending(){return !!((lighting?.enabled||lighting?.debug)&&lighting?.solar.needsFrame)},
    get flightPending(){return !!flightRocks?.pending},
    async initWater(){
      if(!profile?.lake)return;
      group.visible=false;
      try{water=await profile.lake.createWater(renderer)}
      finally{group.visible=true}
    },
    highlands:!!profile,
    nativeMeadow:!!grassLayer,
    place(theme,camera,yaw,level){tree?.frame(theme,camera,yaw,level)},
    update(s,camera,theme){
      tree?.update(s);
      u.foliage.value=theme?s.season:-1;
      u.toView.value.setFromMatrix4(camera.matrixWorldInverse);
      airProfile(s,0,u.layers.value);
      const layers=s.cloudscape&&!s.passage;
      // UNITY fix: Highlands keeps the PHOTON aerial boost; Valley's
      // kilometre-scale sightlines were tuned on the legacy coefficients
      // and the boosted extinction veiled even the near foreground.
      u.layers.value.y*=(lighting?.photon&&profile)?(layers?1.35:2.55):layers?1.12:2.16;
      u.layers.value.w+=.0064*s.snow**3+(.0054-.0051*(s.passage?.weight??0))*s.rain**3;
      const hit=s.strike,source=hit?.source??s.flash;
      u.impactWave.value.set(source.x,source.z,hit?.age??0,hit&&hit.age>=0?source.strength:0);
      u.stroke.value.copy(source);
      if(hit)u.stroke.value.y=groundAt(source.x,source.z);
      u.channelAxis.value.set(hit?.cloudX??source.x,source.y,hit?.cloudZ??source.z).sub(u.stroke.value);
      u.discharge.value.set(hit?.returnStroke??0,hit?.impact??0,hit?.afterglow??0,
        Math.max(40,source.y-u.stroke.value.y));
      u.time.value=s.time;u.wind.value.set(s.windX,s.windZ);
      writeStormUniforms(s.passage,u.stormAxis.value,u.stormTiming.value);
      u.passing.value=s.passage?.weight??0;
      u.skyFill.value=layers?s.ambient/.575:1;
      u.localRain.value=layers&&s.cloudscape.shower?s.front:0;
      const age=s.passage?.phase??0;
      const mist=(layers?.72*T.MathUtils.smoothstep(s.fog,.128,.38):
        theme==='after'?.4:theme==='blue'?.76:.33*T.MathUtils.smoothstep(age,19.5,23)*
        (1-T.MathUtils.smoothstep(age,26,30)))*(1-s.rain);
      if(mist>.001)banks??=createMistBanks({scene:group,seed:313,count:248,
        groundAt(x,z){if(profile)return groundAt(x,z);const y=ridge(x,z);return y>lake+3?y:null}});
      banks?.update(camera,s,mist);
      u.night.value=s.night;u.wet.value=s.wetness;u.mist.value=s.fog;
      u.snow.value=Math.max(s.snowCover,s.snow*.59);
      u.flurry.value=s.snow;u.glow.value=s.charge;
      u.sun.value.copy(s.sun);u.power.value=s.sunlight;
      u.horizon.value.copy(s.horizon);u.beam.value.copy(s.tint);
      if(theme==='blue'&&s.moonlight>0){
        u.sun.value.copy(s.moon);
        u.power.value+=.3*s.moonlight;
        u.beam.value.setRGB(.34,.54,.99);
      }
      if(lighting){
        u.lightDirect.value=T.MathUtils.smoothstep(s.sun.y,.006,.035)*(1-.87*T.MathUtils.smoothstep(s.clouds??0,.35,.95))*(1-.7*(s.rain??0));
        lighting.direct=u.lightDirect.value;
        if(lighting.photon)updatePhotonRig(s,lighting.photonRig);
        if(!profile&&lighting.photon){
          // UNITY fix: the shared rig tapers its direct term hard at
          // low sun (altitude + sqrt curve in photon.js), which is
          // balanced for the Highlands meadow plot but leaves Valley's
          // slopes with almost no directional light — the solar
          // sweep's shadows exist yet have nothing to occlude, and the
          // sky fill washes every distance alike. Valley rebalances
          // its own rig instance: direct up (most at low sun), sky and
          // ground fill down, so shadowed slopes separate from lit
          // ones and long golden shadows can rake.
          const rig=lighting.photonRig;
          const low=1-T.MathUtils.smoothstep(s.sun.y,.05,.38);
          rig.sun.multiplyScalar(valleyPhoton.directBase+valleyPhoton.directLowSun*low);
          const fill=valleyPhoton.fillBase-valleyPhoton.fillLowSun*low;
          rig.sky.multiplyScalar(fill);
          rig.ground.multiplyScalar(fill);
        }
        if(lighting.enabled||lighting.debug){lighting.solar.update(s.sun);lighting.contact.update(camera,flightActive,s.sun)}
      }
      if(flightActive){
        flightRocks?.update(camera);
        flightGrass?.update(s,camera,theme,lighting);
      }else grassLayer?.update(s,camera,theme,lighting);
      water?.weather(lighting?.photon?photonWaterWeather(s,lighting.photonRig,waterState):s);
    },
    get surface(){
      baselineFilm=true;film??=seasonLight(renderer,gpuPass);
      return film.surface;
    },
    frame(camera,state,theme){
      // Only in Fly mode, skip the opaque capture/composite when the entire
      // lake lies outside the frustum. Weather still updates its native state.
      if(lighting?.debug)return renderer.render(scene,camera);
      const visibleWater=!flightActive||profile.lake.visibleFrom(camera)?water:undefined;
      const photon=!!lighting?.photon;
      if(theme&&!photon)baselineFilm=true;
      const useFilm=!!theme||!!(lighting?baselineFilm:film);
      if(useFilm)film??=seasonLight(renderer,gpuPass);
      // Scope the output transform to this one Highlands draw. Other
      // scenes and the Before view retain the original ACES/exposure.
      const tone=renderer.toneMapping,exposure=renderer.toneMappingExposure;
      try{
        // UNITY fix: Valley's legacy-calibrated albedos sit slightly
        // deeper under AgX than Highlands' PHOTON-calibrated meadow.
        if(photon){renderer.toneMapping=T.AgXToneMapping;renderer.toneMappingExposure=lighting.photonRig.exposure*(profile?1:.82)}
        if(useFilm)film.render(scene,camera,state,theme,visibleWater,photon);
        else if(visibleWater)visibleWater.render(scene,camera,state.time);
        else renderer.render(scene,camera);
      }finally{renderer.toneMapping=tone;renderer.toneMappingExposure=exposure}
    },
    dispose(){
      setFlight(false);detailTexture?.dispose();lighting?.dispose();water?.dispose();film?.dispose();banks?.dispose();tree?.dispose();grassLayer?.dispose();
      group.removeFromParent();firAtlas.dispose();stands.dispose();
      for(const m of group.children){m.geometry.dispose();m.material.dispose()}
    }
  };
}
