const {test}=require('node:test'),assert=require('node:assert/strict');
const assets=require('../static/project-assets.js');
const fixture=()=>({version:1,meta:{},images:[{id:'a',data:'active',original:'huge original'},{id:'b',data:'deleted'},{id:'c',data:'hidden'},{id:'d',data:'stroke'}],logos:[{id:'brand',data:'custom'},{id:'deleted',data:'unused'}],fonts:[{role:'Replica LL',data:'font'},{role:'unused',data:'other'}],boards:[{imageId:'a',elements:{title:{role:'Replica LL'},logo:{source:'brand'}}}],carousel:{objects:[{type:'image',imageId:'c',visible:false},{type:'path',fillMode:'solid',imageId:'b',strokeMode:'image',strokeImageId:'d'}]},textOverrides:{a:{title:true},b:{title:true}},exportOptions:{format:'png'},toolPreferences:{lineHeight:150}});
test('MKW excludes deleted assets and duplicate originals, retains hidden objects and stroke images',()=>{const project=fixture(),packed=assets.compact(project);assert.deepEqual(packed.images.map(im=>im.id),['a','c','d']);assert.deepEqual(packed.fonts.map(f=>f.role),['Replica LL']);assert.equal(packed.logos.length,1);assert.equal(packed.images[0].original,undefined);assert.equal(packed.exportOptions,undefined);assert.equal(packed.toolPreferences,undefined);assert.equal(packed.textOverrides.b,undefined);assert.equal(packed.carousel.objects[1].imageId,undefined);assert.equal(project.images.length,4);assert.equal(project.images[0].original,'huge original');assert.equal(assets.hydrate(packed).images[0].original,'active')});
test('disabled image fills do not discard images still used elsewhere',()=>{const project=fixture();project.carousel.objects.push({type:'path',fillMode:'image',imageId:'b',fillEnabled:false});assert(assets.compact(project).images.some(im=>im.id==='b'))});
test('save snapshots isolate mutable layout and preserve immutable asset identities',()=>{const project=fixture(),saved=assets.capture(project);assert.equal(saved.images[0],project.images[0]);assert.equal(saved.fonts[0],project.fonts[0]);assert.equal(saved.logos[0],project.logos[0]);assert.notEqual(saved.images,project.images);project.meta.title='Later edit';project.boards[0].elements.title.role='Later font';project.images.splice(0,1);assert.equal(saved.meta.title,undefined);assert.equal(saved.boards[0].elements.title.role,'Replica LL');assert.equal(saved.images.length,4);assert.deepEqual(assets.compact(saved).images.map(im=>im.id),['a','c','d']);assert.equal(Object.hasOwn(saved,'familyOverrides'),false)});

test('carousel custom logos remain portable; unused replacements are discarded',()=>{const project=fixture();project.carousel.objects.push({id:'logo',type:'logo',source:'brand'});const packed=assets.compact(project);assert(packed.logos.some(logo=>logo.id==='brand'));project.boards=[];project.carousel.objects[project.carousel.objects.length-1].source='white';assert.equal(assets.compact(project).logos.length,0)});

test("explicit campaign logo assets remain available without a layer; unused sponsors do not", () => {
  const project = fixture();
  project.logos[1].projectLogo = true;
  project.logos.push({ id: "sponsor", purpose: "sponsor", projectLogo: true });
  assert.deepEqual(assets.compact(project).logos.map((l) => l.id), ["brand", "deleted"]);
  assert.deepEqual(assets.customLogos(project).map((l) => l.id), ["brand", "deleted"]);
});

test("removing custom logos is atomic across locked, hidden, and sponsor references", () => {
  const project = fixture();
  const logo = { type: "logo", source: "brand", w: 100, h: 50, visible: false, locked: true, x: 42 };
  project.carousel.objects.push(logo);
  const before = assets.capture(project);
  assert.equal(assets.removeCustomLogo(project, "brand", .2), false);
  assert.deepEqual(project, before);
  logo.locked = false;
  project.boards[0].sponsors = { groups: [{ logos: [{ id: "brand" }] }] };
  assert.equal(assets.removeCustomLogo(project, "brand", .2), false);
  delete project.boards[0].sponsors;
  const undo = assets.capture(project);
  assert.equal(assets.removeCustomLogo(project, "brand", .2), true);
  assert.deepEqual(logo, { type: "logo", source: "black", w: 100, h: 20, visible: false, locked: false, x: 42 });
  assert.deepEqual(project.boards[0].elements.logo, { source: "black", visible: false });
  assert.equal(assets.references(project).logos.has("brand"), false);
  assert.equal(undo.carousel.objects.at(-1).source, "brand");
  assert.equal(undo.logos[0].data, "custom");
});
