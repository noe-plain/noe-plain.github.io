"""Independent ZIP/XML checks for the experimental IDML packets."""
import base64
import hashlib
import struct
import zlib
import io
import json
import sys
import zipfile
import xml.etree.ElementTree as ET

NS = '{http://ns.adobe.com/AdobeInDesign/idml/1.0/packaging}'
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
refs = [el.get('src') for el in design if el.tag.startswith(NS)]
assert all(n in roots for n in refs) and len(set(refs)) == len(refs)
assert set(refs) == set(roots) - {'META-INF/container.xml', 'designmap.xml'}
ids = [el.get('Self') for root in roots.values() for el in root.iter() if el.get('Self')]
assert len(ids) == len(set(ids))

spread_refs = design.findall(NS + 'Spread')
story_refs = design.findall(NS + 'Story')
stories = [roots[ref.get('src')].find('Story') for ref in story_refs]
assert all(story is not None for story in stories)
assert [story.get('Self') for story in stories] == design.get('StoryList').split()
assert len(entries) == 7 + len(spread_refs) + len(story_refs)
assert len(spread_refs) in range(1, 9)
assert len(story_refs) == len(spread_refs) or (not story_refs and len(spread_refs) == 1)
prefs = roots['Resources/Preferences.xml'].find('DocumentPreference')
assert prefs.get('FacingPages') == 'false' and prefs.get('AllowPageShuffle') == 'false'
# The preference is InDesign's initial document seed, not the actual spread count.
assert prefs.get('PagesPerDocument') == '1'

pages = []
expected_y = 0
for i, spread_ref in enumerate(spread_refs):
    spread, = roots[spread_ref.get('src')].findall('Spread')
    assert spread_ref.get('src') == 'Spreads/Spread_' + spread.get('Self') + '.xml'
    assert spread.get('PageCount') == '1' and spread.get('AllowPageShuffle') == 'false'
    assert list(map(float, spread.get('ItemTransform').split())) == [1, 0, 0, 1, 0, expected_y]
    page, = spread.findall('Page')
    assert page.get('Name') == str(i + 1)
    assert page.get('AppliedMaster') == 'n' and page.get('ItemTransform') == '1 0 0 1 0 0'
    bounds = list(map(float, page.get('GeometricBounds').split()))
    assert bounds[:2] == [0, 0] and bounds[2] > 0 and bounds[3] > 0
    result = {'width': bounds[3], 'height': bounds[2]}
    graphics = spread.findall('Rectangle')
    assert len(graphics) <= 1
    if graphics:
        rectangle, = graphics
        assert rectangle.get('ItemLayer') == design.find('Layer').get('Self')
        assert rectangle.get('ContentType') == 'GraphicType'
        stroke_none = rectangle.get('StrokeWeight') == '0'
        assert stroke_none
        frame_matrix = list(map(float, rectangle.get('ItemTransform').split()))
        assert frame_matrix[:4] == [1, 0, 0, 1]
        path = rectangle.find('./Properties/PathGeometry/GeometryPathType')
        assert path.get('PathOpen') == 'false'
        corners = [list(map(float, point.get('Anchor').split()))
                   for point in path.findall('./PathPointArray/PathPointType')]
        assert len(corners) == 4
        frame_w, frame_h = corners[2]
        assert corners == [[0,0], [0,frame_h], [frame_w,frame_h], [frame_w,0]]
        assert 0 <= frame_matrix[4] < frame_matrix[4] + frame_w <= bounds[3]
        assert 72 <= frame_matrix[5] < frame_matrix[5] + frame_h <= bounds[2]
        image, = rectangle.findall('Image')
        link, = image.findall('Link')
        assert link.get('StoredState') == 'Embedded'
        assert link.get('LinkResourceFormat') == image.get('ImageTypeName') == '$ID/Portable Network Graphics (PNG)'
        assert link.get('LinkResourceURI') == 'file:/MKW-IDML-Pruefgrafik.png'
        image_matrix = list(map(float, image.get('ItemTransform').split()))
        assert image_matrix[1:3] == [0,0] and image_matrix[0] == image_matrix[3]
        normalized = image.find('./Properties/GraphicBounds')
        payload = base64.b64decode(image.findtext('./Properties/Contents'), validate=True)
        assert payload[:8] == b'\x89PNG\r\n\x1a\n'
        pos, chunks, pixels = 8, [], bytearray()
        while pos < len(payload):
            length, chunk = struct.unpack('>I4s', payload[pos:pos+8])
            data_end = pos + 8 + length
            assert data_end + 4 <= len(payload)
            data = payload[pos+8:data_end]
            assert zlib.crc32(chunk + data) == struct.unpack('>I', payload[data_end:data_end+4])[0]
            chunks.append(chunk)
            if chunk == b'IDAT':
                pixels.extend(data)
            pos = data_end + 4
        assert chunks[0] == b'IHDR' and chunks[-1] == b'IEND' and pixels
        w,h,depth,kind = struct.unpack('>IIBB', payload[16:26])
        assert depth == 8 and kind == 2 and len(zlib.decompress(pixels)) == (1 + w*3)*h
        assert [float(normalized.get(key)) for key in ('Left','Top','Right','Bottom')] == [0,0,w,h]
        assert image_matrix[4]+w*image_matrix[0] >= frame_w
        assert image_matrix[5]+h*image_matrix[3] >= frame_h
        result['graphic'] = {
            'frame': frame_matrix[4:] + [frame_w, frame_h], 'matrix': image_matrix,
            'pixels': [w,h], 'sha256': hashlib.sha256(payload).hexdigest(),
        }
    if stories:
        story = stories[i]
        assert story_refs[i].get('src') == 'Stories/Story_' + story.get('Self') + '.xml'
        frame, = spread.findall('TextFrame')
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
            corners.append(list(map(float, point.get('Anchor').split())))
        assert corners == [[36, 36], [36, bounds[2]-36], [bounds[3]-36, bounds[2]-36], [bounds[3]-36, 36]]
        text_range, = story.findall('./ParagraphStyleRange/CharacterStyleRange')
        font = text_range.find('./Properties/AppliedFont')
        assert font.get('type') == 'string' and font.text == 'Arial'
        content, = text_range.findall('Content')
        result.update(text=content.text, font=font.text, size=float(text_range.get('PointSize')),
                      style=text_range.get('FontStyle'), corners=corners)
    else:
        assert not spread.findall('TextFrame')
    pages.append(result)
    expected_y += bounds[2] + 72

assert [float(prefs.get('PageWidth')), float(prefs.get('PageHeight'))] == [pages[0]['width'], pages[0]['height']]
assert sum(len(root.findall('.//TextFrame')) for root in roots.values()) == len(stories)
name = design.get('Name')
report = dict(pages[0], name=name, pages=1) if len(pages) == 1 else {
    'name': name, 'pages': len(pages), 'spreads': len(spread_refs), 'records': pages,
}
print(json.dumps(report))
