"""Validate the exported textures, including the second game-distance atlas."""
from pathlib import Path
import sys,json
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'turntable'))
from paint import unpack

def verify(root,source):
    report={}
    for who in ('Repa','Remi'):
        before=unpack(source/(who+'.glb'))
        for target in (root,root/'distance'):
            maps=unpack(target/(who+'.glb'));note={}
            for kind,im in maps.items():
                values=np.asarray(im)
                x,y,X,Y=[round(s*im.width/2048) for s in (977,1165,2038,1467)]
                tile=values[y:Y,x:X]
                if kind=='color':
                    # Every meridian sees the same four transitions. The only
                    # varying signal on this surface is the orange/brown albedo.
                    band=tile[:,:,0]<180
                    transitions=np.count_nonzero(band[:,1:]!=band[:,:-1],axis=1)
                    assert np.all(transitions==4) and (band==band[:1]).all()
                    note['closedBrownBands']=2
                else:
                    expected=np.array([128,128,255] if kind=='normal' else [255,207,0],np.int16)
                    deviation=int(np.abs(tile.astype(np.int16)-expected).max())
                    assert deviation<=1,(who,kind,deviation)
                    note[kind+'MaxByteError']=deviation
                if target==root:
                    old=np.asarray(before[kind])
                    x0,y0,x1,y1=[round(s*im.width/2048) for s in (972,1160,2043,1472)]
                    mask=np.ones(values.shape[:2],bool);mask[y0:y1,x0:x1]=False
                    assert np.array_equal(values[mask],old[mask]),(who,kind,'outside tail changed')
            report[(target.name if target!=root else 'hero')+'-'+who]=note
    (root/'pigment.json').write_text(json.dumps(report,indent=2)+'\n')
if __name__=='__main__':verify(*map(Path,sys.argv[1:]))
