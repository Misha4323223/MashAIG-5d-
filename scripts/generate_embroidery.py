#!/usr/bin/env python3
import json
import sys
import os
from PIL import Image, ImageDraw
import pyembroidery

def create_pattern_preview(pattern, color_count, output_path):
    """Create a visual preview of the pattern"""
    height = len(pattern)
    width = len(pattern[0]) if pattern else 0
    
    if width == 0 or height == 0:
        return False
    
    # Define colors for preview
    colors = [
        (0, 0, 0),      # Black
        (255, 0, 0),    # Red
        (0, 255, 0),    # Green
        (0, 0, 255),    # Blue
        (255, 255, 0),  # Yellow
        (255, 0, 255),  # Magenta
        (0, 255, 255),  # Cyan
        (255, 255, 255) # White
    ]
    
    # Scale up for visibility
    scale = max(1, 400 // max(width, height))
    
    # Create image
    img = Image.new('RGB', (width * scale, height * scale), (255, 255, 255))
    draw = ImageDraw.Draw(img)
    
    for y in range(height):
        for x in range(width):
            color_index = pattern[y][x] % len(colors)
            color = colors[color_index]
            
            x1 = x * scale
            y1 = y * scale
            x2 = x1 + scale
            y2 = y1 + scale
            
            draw.rectangle([x1, y1, x2, y2], fill=color)
    
    img.save(output_path)
    return True

def pattern_to_embroidery(pattern, pattern_id, output_dir):
    """Convert pixel pattern to embroidery files"""
    height = len(pattern)
    width = len(pattern[0]) if pattern else 0
    
    if width == 0 or height == 0:
        return []
    
    # Create embroidery pattern
    write = pyembroidery.write
    
    # Create a basic embroidery pattern
    pattern_obj = pyembroidery.EmbPattern()
    
    # Scale factor for embroidery (millimeters)
    scale = 10.0  # 1 pixel = 10mm
    
    for y in range(height):
        for x in range(width):
            if pattern[y][x] > 0:  # Only create stitches for non-background pixels
                # Add stitch at position
                pattern_obj.move_abs(x * scale, y * scale)
                pattern_obj.stitch_abs(x * scale, y * scale)
    
    pattern_obj.end()
    
    # Generate files in different formats
    formats = ['dst', 'pes', 'jef', 'exp']
    generated_files = []
    
    for fmt in formats:
        output_path = os.path.join(output_dir, f"{pattern_id}.{fmt}")
        try:
            write(pattern_obj, output_path)
            generated_files.append(fmt)
        except Exception as e:
            print(f"Warning: Failed to generate .{fmt} file: {e}", file=sys.stderr)
    
    return generated_files

def main():
    try:
        # Read input from stdin
        input_data = json.loads(sys.stdin.read())
        
        pattern = input_data['pattern']
        grid_size = input_data['gridSize']
        color_count = input_data['colorCount']
        pattern_type = input_data['patternType']
        output_dir = input_data['outputDir']
        pattern_id = input_data['patternId']
        
        # Create preview image
        preview_dir = os.path.join(os.path.dirname(output_dir), 'generated-images')
        os.makedirs(preview_dir, exist_ok=True)
        
        preview_path = os.path.join(preview_dir, f"{pattern_id}_preview.png")
        preview_created = create_pattern_preview(pattern, color_count, preview_path)
        
        # Generate embroidery files
        generated_formats = pattern_to_embroidery(pattern, pattern_id, output_dir)
        
        # Return result
        result = {
            "success": True,
            "pattern_id": pattern_id,
            "preview_created": preview_created,
            "generated_formats": generated_formats,
            "files_count": len(generated_formats)
        }
        
        print(json.dumps(result))
        
    except Exception as e:
        error_result = {
            "success": False,
            "error": str(e)
        }
        print(json.dumps(error_result))
        sys.exit(1)

if __name__ == "__main__":
    main()