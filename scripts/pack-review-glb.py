"""Lossless RGB repack: remove opaque alpha from PNG, preserve all mesh/animation bytes."""
from pathlib import Path
from PIL import Image
import struct,json,io,hashlib,sys
src=Path(sys.argv[1]);dst=Path(sys.argv[2]);data=src.read_bytes();size=struct.unpack_from('<I',data,12)[0];doc=json.loads(data[20:20+size]);base=20+size;binary=data[base+8:];replacements={};stats=[]
for image in doc.get('images',[]):
 if image.get('mimeType')!='image/png':continue
 view=doc['bufferViews'][image['bufferView']];old=binary[view.get('byteOffset',0):view.get('byteOffset',0)+view['byteLength']];im=Image.open(io.BytesIO(old))
 if im.mode=='RGBA' and im.getextrema()[3]==(255,255):
  rgb=im.convert('RGB');out=io.BytesIO();rgb.save(out,format='PNG',optimize=True,compress_level=9);new=out.getvalue();assert Image.open(io.BytesIO(new)).tobytes()==rgb.tobytes()
  if len(new)<len(old):replacements[image['bufferView']]=new;stats.append({'image':image.get('name'),'before':len(old),'after':len(new),'RGB_identical':True})
out=bytearray()
for i,v in enumerate(doc['bufferViews']):
 b=replacements.get(i,binary[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']]);out+=b'\0'*(-len(out)%4);v['byteOffset']=len(out);v['byteLength']=len(b);out+=b
out+=b'\0'*(-len(out)%4);doc['buffers'][0]['byteLength']=len(out);js=json.dumps(doc,separators=(',',':')).encode();js+=b' '*(-len(js)%4)
result=struct.pack('<III',0x46546c67,2,28+len(js)+len(out))+struct.pack('<II',len(js),0x4e4f534a)+js+struct.pack('<II',len(out),0x004e4942)+out;dst.write_bytes(result);record={'source':str(src),'output':str(dst),'before':len(data),'after':len(result),'sha256':hashlib.sha256(result).hexdigest(),'images':stats};dst.with_suffix('.packing.json').write_text(json.dumps(record,indent=2));print(json.dumps(record))
