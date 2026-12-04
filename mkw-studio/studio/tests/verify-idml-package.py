"""Independent ZIP/XML checks for the experimental single IDML page."""
import io, json, sys, zipfile
import xml.etree.ElementTree as ET
archive = zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()))
entries = archive.infolist()
assert entries[0].filename == 'mimetype' and entries[0].compress_type == zipfile.ZIP_STORED
assert archive.read('mimetype') == b'application/vnd.adobe.indesign-idml-package'
assert len(entries) == len(set(archive.namelist()))
assert archive.testzip() is None
assert all(not n.startswith('/') and '..' not in n.split('/') for n in archive.namelist())
roots = {n: ET.fromstring(archive.read(n)) for n in archive.namelist() if n.endswith('.xml')}
container = roots['META-INF/container.xml']
assert container.find('.//{urn:oasis:names:tc:opendocument:xmlns:container}rootfile').get('full-path') == 'designmap.xml'
design = roots['designmap.xml']
refs = [el.get('src') for el in design if el.tag.startswith('{http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging}')]
assert all(n in roots for n in refs) and len(set(refs)) == len(refs)
ids = [el.get('Self') for root in roots.values() for el in root.iter() if el.get('Self')]
assert len(ids) == len(set(ids))
pages = [el for root in roots.values() for el in root.iter('Page')]
assert len(pages) == 1
bounds = [float(v) for v in pages[0].get('GeometricBounds').split()]
prefs = roots['Resources/Preferences.xml'].find('DocumentPreference')
assert prefs.get('FacingPages') == 'false' and prefs.get('PagesPerDocument') == '1'
assert bounds == [0, 0, float(prefs.get('PageHeight')), float(prefs.get('PageWidth'))]
result = {'width': bounds[3], 'height': bounds[2], 'name': design.get('Name'), 'pages': len(pages)}
stories = [el for root in roots.values() for el in root.iter('Story')]
frames = [el for root in roots.values() for el in root.iter('TextFrame')]
if not stories:
    assert len(entries) == 8 and len(refs) == 5 and not frames
    assert design.get('StoryList') == ''
    assert not any(el.tag == 'Rectangle' for root in roots.values() for el in root.iter())
else:
    assert len(entries) == 9 and len(refs) == 6 and len(frames) == len(stories) == 1
    story_path, = (ref for ref in refs if ref.startswith('Stories/'))
    story = roots[story_path].find('Story')
    assert story is stories[0] and story.get('Self') == design.get('StoryList')
    frame, = frames
    assert roots['Spreads/Spread_uSpread.xml'].find('./Spread/TextFrame') is frame
    assert frame.get('ParentStory') == story.get('Self')
    assert frame.get('ItemLayer') == design.find('Layer').get('Self')
    assert frame.get('ContentType') == 'TextType'
    assert frame.get('ItemTransform') == '1 0 0 1 0 0'
    assert frame.get('PreviousTextFrame') == frame.get('NextTextFrame') == 'n'
    geometry = frame.find('./Properties/PathGeometry/GeometryPathType')
    assert geometry.get('PathOpen') == 'false'
    corners = []
    for point in geometry.findall('./PathPointArray/PathPointType'):
        assert point.get('Anchor') == point.get('LeftDirection') == point.get('RightDirection')
        corners.append([float(v) for v in point.get('Anchor').split()])
    assert corners == [[36,36], [36,bounds[2]-36], [bounds[3]-36,bounds[2]-36], [bounds[3]-36,36]]
    text_range, = story.findall('./ParagraphStyleRange/CharacterStyleRange')
    font = text_range.find('./Properties/AppliedFont')
    assert font.get('type') == 'string' and font.text == 'Arial'
    content, = text_range.findall('Content')
    result.update(text=content.text, font=font.text, size=float(text_range.get('PointSize')),
                  style=text_range.get('FontStyle'), corners=corners)
print(json.dumps(result))
