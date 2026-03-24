"""生成文档抓取器图标"""
import struct, zlib, base64, os

def make_png(size):
    """生成一个简洁的文档图标 PNG"""
    s = size
    img = [[(255,255,255,0)]*s for _ in range(s)]

    def fill_rect(x1,y1,x2,y2,color):
        for y in range(max(0,y1), min(s,y2)):
            for x in range(max(0,x1), min(s,x2)):
                img[y][x] = color

    def blend(base, overlay, alpha):
        return tuple(int(b*(1-alpha) + o*alpha) for b,o in zip(base,overlay))

    # 颜色
    bg1     = (26,  86, 219)  # 蓝色渐变起点
    bg2     = (30,  58, 138)  # 蓝色渐变终点
    white   = (255,255,255,255)
    green   = (34, 197, 94,  255)
    white_t = (255,255,255,200)

    p = s / 24.0  # 基准单位

    # 圆角背景：渐变模拟（逐行颜色过渡）
    r = int(s * 0.22)  # 圆角半径
    for y in range(s):
        t = y / (s-1)
        row_color = (
            int(bg1[0]*(1-t) + bg2[0]*t),
            int(bg1[1]*(1-t) + bg2[1]*t),
            int(bg1[2]*(1-t) + bg2[2]*t),
        )
        for x in range(s):
            # 圆角裁剪
            in_rect = True
            dx = dy = 0
            if x < r and y < r: dx,dy = r-x, r-y
            elif x > s-1-r and y < r: dx,dy = x-(s-1-r), r-y
            elif x < r and y > s-1-r: dx,dy = r-x, y-(s-1-r)
            elif x > s-1-r and y > s-1-r: dx,dy = x-(s-1-r), y-(s-1-r)
            if dx*dx + dy*dy > r*r:
                in_rect = False

            if in_rect:
                img[y][x] = (*row_color, 255)

    def draw_line_h(y, x1, x2, color, thick=1):
        for t in range(thick):
            for x in range(x1, x2+1):
                yy = y + t
                if 0 <= yy < s and 0 <= x < s:
                    img[yy][x] = color

    def draw_doc():
        # 文档轮廓（缩放到图标大小）
        # 文档矩形：约 5,3 ~ 19,21 (24单位坐标)
        bx1 = int(4*p); bx2 = int(20*p)
        by1 = int(2*p); by2 = int(22*p)
        bw = int(1.5*p) if size >= 32 else 1

        # 填充文档背景（略浅白色）
        for y in range(by1, by2):
            for x in range(bx1, bx2):
                img[y][x] = (255,255,255,230)

        # 折角效果
        fold = int(4*p)
        for y in range(by1, by1+fold):
            for x in range(bx2-fold, bx2):
                dist = (y-by1) + (bx2-x)
                if dist < fold:
                    img[y][x] = (*bg2, 255)
                elif dist == fold:
                    img[y][x] = (*bg1, 255)

        # 文字行
        line_color = (*bg1, 200)
        lh = int(2.5*p) if size >= 48 else 2
        lw = int(0.8*p) if size >= 48 else 1
        margins = [
            (int(6*p), int(10*p), int(18*p)),
            (int(9*p), int(6*p),  int(18*p)),
            (int(12*p),int(6*p),  int(18*p)),
            (int(15*p),int(6*p),  int(14*p)),
        ]
        for (ly, lx1, lx2) in margins:
            if ly < s and ly+lh < s:
                draw_line_h(ly, lx1, lx2, line_color, lh)

    draw_doc()

    # 绿色角标圆圈（右上角）
    if size >= 32:
        cx = int(17.5*p); cy = int(4.5*p); cr = int(3.5*p)
        for y in range(s):
            for x in range(s):
                d2 = (x-cx)**2 + (y-cy)**2
                if d2 <= cr*cr:
                    img[y][x] = green

        # 勾 ✓
        if size >= 48:
            ck_points = [
                (int(15.8*p), int(4.5*p)),
                (int(17.2*p), int(5.8*p)),
                (int(19.3*p), int(3.2*p)),
            ]
            for i in range(len(ck_points)-1):
                x0,y0 = ck_points[i]; x1,y1 = ck_points[i+1]
                steps = max(abs(x1-x0), abs(y1-y0)) * 2
                for t in range(steps+1):
                    fx = x0 + (x1-x0)*t/max(steps,1)
                    fy = y0 + (y1-y0)*t/max(steps,1)
                    for dy in range(-1,2):
                        for dx in range(-1,2):
                            px,py = int(fx)+dx, int(fy)+dy
                            if 0<=px<s and 0<=py<s:
                                img[py][px] = white

    return img

def encode_png(pixels):
    s = len(pixels)
    raw = b''
    for row in pixels:
        raw += b'\x00'
        for r,g,b,a in row:
            raw += bytes([r,g,b,a])
    compressed = zlib.compress(raw, 9)

    def chunk(name, data):
        c = len(data).to_bytes(4,'big') + name + data
        crc = zlib.crc32(name + data) & 0xffffffff
        return c + crc.to_bytes(4,'big')

    ihdr = struct.pack('>IIBBBBB', s, s, 8, 2|1, 0, 0, 0)  # RGBA
    # 修正：bit depth=8, color type=6(RGBA)
    ihdr = struct.pack('>II', s, s) + bytes([8, 6, 0, 0, 0])

    out  = b'\x89PNG\r\n\x1a\n'
    out += chunk(b'IHDR', ihdr)
    out += chunk(b'IDAT', compressed)
    out += chunk(b'IEND', b'')
    return out

out_dir = os.path.join(os.path.dirname(__file__), 'icons')
os.makedirs(out_dir, exist_ok=True)

for sz in [16, 32, 48, 128]:
    pixels = make_png(sz)
    data = encode_png(pixels)
    path = os.path.join(out_dir, f'icon-{sz}.png')
    with open(path, 'wb') as f:
        f.write(data)
    print(f'Generated {path} ({len(data)} bytes)')

print('Icons generated!')
